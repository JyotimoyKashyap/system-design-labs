package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Payment;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ResourceNotFoundException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.BookingRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PaymentRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentProcessor;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentProcessor.PaymentResult;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentProcessorFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;

@Service
public class PaymentService {

    private static final int MAX_INVENTORY_RELEASE_RETRIES = 3;

    private final PaymentRepository paymentRepository;
    private final BookingRepository bookingRepository;
    private final PaymentProcessorFactory processorFactory;
    private final RoomInventoryService roomInventoryService;
    private final TransactionTemplate transactionTemplate;
    private final JsonMapper jsonMapper;

    public PaymentService(
            PaymentRepository paymentRepository,
            BookingRepository bookingRepository,
            PaymentProcessorFactory processorFactory,
            RoomInventoryService roomInventoryService,
            TransactionTemplate transactionTemplate,
            JsonMapper jsonMapper
    ) {
        this.paymentRepository = paymentRepository;
        this.bookingRepository = bookingRepository;
        this.processorFactory = processorFactory;
        this.roomInventoryService = roomInventoryService;
        this.transactionTemplate = transactionTemplate;
        this.jsonMapper = jsonMapper;
    }

    /**
     * Processes an idempotent payment using a two-phase claim-and-finalize flow:
     * claims {@code BookingStatus.PAYMENT_PROCESSING} (guarded by {@code @Version}) and inserts a
     * {@code PENDING} payment record before calling the payment gateway, preventing concurrent dual-charges.
     */
    public PaymentResponse processPayment(String bookingId, PaymentRequest request) {
        String idempotencyKey = request.idempotencyKey().trim();
        String normalizedMethod = request.method().trim().toUpperCase(Locale.ROOT);

        Optional<Payment> existingPayment = paymentRepository.findByIdempotencyKey(idempotencyKey);
        if (existingPayment.isPresent()) {
            return replayExistingPayment(existingPayment.get(), bookingId, normalizedMethod);
        }

        PaymentProcessor processor = processorFactory.getProcessor(normalizedMethod);
        processor.validate(request.details());
        String detailsJson = jsonMapper.writeValueAsString(processor.sanitizeDetails(request.details()));

        ClaimResult claim = claimPaymentSlot(bookingId, idempotencyKey, normalizedMethod, detailsJson);
        if (claim.replayedResponse() != null) {
            return claim.replayedResponse();
        }

        PaymentResult result;
        try {
            result = processor.process(claim.amount(), request.details());
        } catch (RuntimeException ex) {
            revertClaimOnGatewayError(bookingId, claim.paymentId());
            throw ex;
        }

        return finalizePaymentOutcome(bookingId, claim.paymentId(), result);
    }

    private ClaimResult claimPaymentSlot(
            String bookingId,
            String idempotencyKey,
            String normalizedMethod,
            String detailsJson
    ) {
        try {
            return transactionTemplate.execute(status -> {
                Booking booking = bookingRepository.findById(bookingId)
                        .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));
                booking.beginPaymentProcessing();
                bookingRepository.saveAndFlush(booking);

                Payment pending = paymentRepository.save(new Payment(
                        booking,
                        idempotencyKey,
                        normalizedMethod,
                        booking.getTotalAmount(),
                        PaymentStatus.PENDING,
                        null,
                        detailsJson
                ));

                return new ClaimResult(pending.getId(), booking.getTotalAmount(), null);
            });
        } catch (DataIntegrityViolationException ex) {
            Optional<Payment> winner = paymentRepository.findByIdempotencyKey(idempotencyKey);
            if (winner.isPresent()) {
                return new ClaimResult(
                        null, null, replayExistingPayment(winner.get(), bookingId, normalizedMethod)
                );
            }
            throw new ConflictException("Concurrent payment conflict for booking '" + bookingId + "'");
        } catch (OptimisticLockingFailureException ex) {
            throw new ConflictException("Booking '" + bookingId + "' is already being processed or paid");
        }
    }

    private void revertClaimOnGatewayError(String bookingId, String paymentId) {
        transactionTemplate.executeWithoutResult(status -> {
            bookingRepository.findById(bookingId).ifPresent(booking -> {
                booking.revertPaymentProcessing();
                bookingRepository.save(booking);
            });
            paymentRepository.findById(paymentId).ifPresent(payment -> {
                payment.markFailedOnError(Instant.now());
                paymentRepository.save(payment);
            });
        });
    }

    private PaymentResponse finalizePaymentOutcome(
            String bookingId,
            String paymentId,
            PaymentResult result
    ) {
        for (int attempt = 1; attempt < MAX_INVENTORY_RELEASE_RETRIES; attempt++) {
            try {
                return executeFinalizeTransaction(bookingId, paymentId, result);
            } catch (OptimisticLockingFailureException ignored) {
                // Retry inventory release in a fresh transaction
            }
        }
        try {
            return executeFinalizeTransaction(bookingId, paymentId, result);
        } catch (OptimisticLockingFailureException ex) {
            throw new ConflictException("Concurrent inventory update conflict during payment release");
        }
    }

    private PaymentResponse executeFinalizeTransaction(
            String bookingId,
            String paymentId,
            PaymentResult result
    ) {
        return transactionTemplate.execute(status -> {
            Booking booking = bookingRepository.findById(bookingId)
                    .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));
            Payment payment = paymentRepository.findById(paymentId)
                    .orElseThrow(() -> new ResourceNotFoundException("Payment not found: " + paymentId));

            if (result.status() != PaymentStatus.SUCCESS) {
                roomInventoryService.releaseRooms(
                        booking.getRoomType().getId(),
                        booking.getCheckIn(),
                        booking.getCheckOut(),
                        booking.getRoomsBooked()
                );
            }

            booking.completePayment(result.status());
            bookingRepository.save(booking);

            payment.complete(result.status(), result.gatewayReference(), Instant.now());
            Payment savedPayment = paymentRepository.save(payment);

            return toPaymentResponse(savedPayment, booking.getStatus());
        });
    }

    private PaymentResponse replayExistingPayment(
            Payment existing,
            String bookingId,
            String normalizedMethod
    ) {
        existing.ensureMatchesReplay(bookingId, normalizedMethod);
        return toPaymentResponse(existing, existing.getBooking().getStatus());
    }

    private PaymentResponse toPaymentResponse(Payment payment, BookingStatus bookingStatus) {
        return new PaymentResponse(
                payment.getId(),
                payment.getBooking().getId(),
                payment.getMethod(),
                payment.getAmount(),
                payment.getStatus().name(),
                bookingStatus.name(),
                payment.getGatewayReference(),
                payment.getProcessedAt()
        );
    }

    private record ClaimResult(String paymentId, BigDecimal amount, PaymentResponse replayedResponse) {
    }
}
