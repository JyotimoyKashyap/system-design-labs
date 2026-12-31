package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Address;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Payment;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.User;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ResourceNotFoundException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.BookingRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PaymentRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.CardPaymentProcessor;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentGateway;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentGateway.GatewayResult;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentProcessorFactory;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.UpiPaymentProcessor;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.WalletPaymentProcessor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PaymentServiceTest {

    @Mock
    private PaymentRepository paymentRepository;
    @Mock
    private BookingRepository bookingRepository;
    @Mock
    private RoomInventoryService roomInventoryService;
    @Mock
    private PaymentGateway paymentGateway;

    private PaymentService paymentService;

    @BeforeEach
    void setUp() {
        PaymentProcessorFactory factory = new PaymentProcessorFactory(List.of(
                new CardPaymentProcessor(paymentGateway),
                new UpiPaymentProcessor(paymentGateway),
                new WalletPaymentProcessor(paymentGateway)
        ));
        TransactionTemplate immediateTx = new TransactionTemplate() {
            @Override
            public <T> T execute(TransactionCallback<T> action) {
                return action.doInTransaction(new SimpleTransactionStatus());
            }
        };
        paymentService = new PaymentService(
                paymentRepository,
                bookingRepository,
                factory,
                roomInventoryService,
                immediateTx,
                JsonMapper.builder().build()
        );
    }

    @Test
    void processPaymentSuccessConfirmsBookingWithoutReleasingInventory() {
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        when(paymentRepository.findByIdempotencyKey("pay-req-1")).thenReturn(Optional.empty());
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));
        when(bookingRepository.saveAndFlush(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        stubPaymentPersistence("pay_5001");
        when(paymentGateway.charge(eq("UPI"), eq(new BigDecimal("16500.00")), any()))
                .thenReturn(new GatewayResult(PaymentStatus.SUCCESS, "mock_txn_8821"));

        PaymentResponse response = paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("upi", "pay-req-1", Map.of("upiId", "aarav@okaxis", "secretPin", "9999"))
        );

        assertThat(response.paymentId()).isEqualTo("pay_5001");
        assertThat(response.method()).isEqualTo("UPI");
        assertThat(response.paymentStatus()).isEqualTo("SUCCESS");
        assertThat(response.bookingStatus()).isEqualTo("CONFIRMED");
        assertThat(response.gatewayReference()).isEqualTo("mock_txn_8821");
        assertThat(response.processedAt()).isNotNull();
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(booking.getPayments()).isEmpty();
        verify(paymentRepository, times(2)).save(any(Payment.class));
        assertThat(lastSavedPaymentDetailsJson).isEqualTo("{\"upiId\":\"aa***@okaxis\"}");

        verifyNoInteractions(roomInventoryService);
    }

    @Test
    void processPaymentFailureReleasesInventoryWithoutRechargingGatewayOnRetry() {
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        when(paymentRepository.findByIdempotencyKey("pay-req-fail")).thenReturn(Optional.empty());
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));
        when(bookingRepository.saveAndFlush(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        stubPaymentPersistence("pay_5002");
        when(paymentGateway.charge(eq("CARD"), eq(new BigDecimal("16500.00")), any()))
                .thenReturn(new GatewayResult(PaymentStatus.FAILED, "mock_txn_fail"));

        // Simulate optimistic lock conflict on first inventory release attempt, then success
        doThrow(new OptimisticLockingFailureException("stale version"))
                .doNothing()
                .when(roomInventoryService)
                .releaseRooms("rt_deluxe", LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 1);

        PaymentResponse response = paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("CARD", "pay-req-fail", Map.of("cardToken", "tok_visa_4242"))
        );

        assertThat(response.paymentStatus()).isEqualTo("FAILED");
        assertThat(response.bookingStatus()).isEqualTo("PAYMENT_FAILED");
        verify(paymentGateway, times(1)).charge(any(), any(), any());
        verify(roomInventoryService, times(2))
                .releaseRooms("rt_deluxe", LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 1);
    }

    @Test
    void processPaymentConcurrentClaimConflictNeverCallsGatewayAndGatewayExceptionRevertsClaim() {
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        when(paymentRepository.findByIdempotencyKey("pay-req-race")).thenReturn(Optional.empty());
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));
        when(bookingRepository.saveAndFlush(any(Booking.class)))
                .thenThrow(new OptimisticLockingFailureException("concurrent claim"));

        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-req-race", Map.of("upiId", "aarav@okaxis"))
        )).isInstanceOf(ConflictException.class)
                .hasMessageContaining("already being processed");

        verifyNoInteractions(paymentGateway);

        // Now simulate an unexpected gateway runtime error after claiming -> booking reverts to PENDING_PAYMENT
        booking.setStatus(BookingStatus.PENDING_PAYMENT);
        when(paymentRepository.findByIdempotencyKey("pay-req-err")).thenReturn(Optional.empty());
        when(bookingRepository.saveAndFlush(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        stubPaymentPersistence("pay_5003");
        when(paymentGateway.charge(eq("UPI"), eq(new BigDecimal("16500.00")), any()))
                .thenThrow(new RuntimeException("gateway timeout"));

        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-req-err", Map.of("upiId", "aarav@okaxis"))
        )).isInstanceOf(RuntimeException.class);

        assertThat(booking.getStatus()).isEqualTo(BookingStatus.PENDING_PAYMENT);
        assertThat(lastSavedPaymentStatus).isEqualTo(PaymentStatus.FAILED);
        assertThat(lastSavedProcessedAt).isNotNull();
    }

    @Test
    void processPaymentHandlesInvalidDetailsPendingReplayAndReleaseRetryExhaustion() {
        // Invalid details fail BEFORE touching bookingRepository
        when(paymentRepository.findByIdempotencyKey("pay-bad")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-bad", Map.of("upiId", "invalid"))
        )).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(bookingRepository, paymentGateway);

        // Concurrent DataIntegrityViolationException replays winner
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        booking.setStatus(BookingStatus.CONFIRMED);
        Payment winner = new Payment(
                booking, "pay-race-winner", "UPI", new BigDecimal("16500.00"),
                PaymentStatus.SUCCESS, "mock_txn_win", "{}"
        );
        ReflectionTestUtils.setField(winner, "id", "pay_win");
        ReflectionTestUtils.setField(winner, "processedAt", Instant.parse("2026-12-01T18:16:05Z"));

        Booking freshPending = pendingBooking("bkg_9001", "16500.00");
        when(paymentRepository.findByIdempotencyKey("pay-race-winner"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(winner));
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(freshPending));
        when(bookingRepository.saveAndFlush(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        when(paymentRepository.save(any(Payment.class))).thenThrow(new DataIntegrityViolationException("dup key"));

        PaymentResponse replayed = paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-race-winner", Map.of("upiId", "aarav@okaxis"))
        );
        assertThat(replayed.paymentId()).isEqualTo("pay_win");
        verifyNoInteractions(paymentGateway);

        // In-flight PENDING replay rejects with 409 Conflict
        Payment inFlight = new Payment(
                freshPending, "pay-inflight", "UPI", new BigDecimal("16500.00"),
                PaymentStatus.PENDING, null, "{}"
        );
        when(paymentRepository.findByIdempotencyKey("pay-inflight")).thenReturn(Optional.of(inFlight));
        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-inflight", Map.of("upiId", "aarav@okaxis"))
        )).isInstanceOf(ConflictException.class)
                .hasMessageContaining("currently in progress");

        // Mismatched method on same bookingId rejects with 409 Conflict
        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("CARD", "pay-race-winner", Map.of("cardToken", "tok_1234"))
        )).isInstanceOf(ConflictException.class);
    }

    @Test
    void processPaymentThrowsConflictWhenInventoryReleaseRetriesExhausted() {
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        when(paymentRepository.findByIdempotencyKey("pay-exhaust")).thenReturn(Optional.empty());
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));
        when(bookingRepository.saveAndFlush(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        stubPaymentPersistence("pay_5999");
        when(paymentGateway.charge(eq("CARD"), eq(new BigDecimal("16500.00")), any()))
                .thenReturn(new GatewayResult(PaymentStatus.FAILED, "mock_txn_fail"));
        doThrow(new OptimisticLockingFailureException("always stale"))
                .when(roomInventoryService)
                .releaseRooms("rt_deluxe", LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 1);

        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("CARD", "pay-exhaust", Map.of("cardToken", "tok_visa_4242"))
        )).isInstanceOf(ConflictException.class)
                .hasMessageContaining("Concurrent inventory update conflict");

        verify(roomInventoryService, times(3))
                .releaseRooms("rt_deluxe", LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 1);
    }

    private String lastSavedPaymentDetailsJson;
    private PaymentStatus lastSavedPaymentStatus;
    private Instant lastSavedProcessedAt;

    private void stubPaymentPersistence(String paymentId) {
        Map<String, Payment> store = new HashMap<>();
        when(paymentRepository.save(any(Payment.class))).thenAnswer(inv -> {
            Payment p = inv.getArgument(0);
            if (p.getId() == null) {
                ReflectionTestUtils.setField(p, "id", paymentId);
            }
            if (p.getProcessedAt() == null) {
                ReflectionTestUtils.setField(p, "processedAt", Instant.parse("2026-12-01T18:16:05Z"));
            }
            lastSavedPaymentDetailsJson = p.getDetailsJson();
            lastSavedPaymentStatus = p.getStatus();
            lastSavedProcessedAt = p.getProcessedAt();
            store.put(p.getId(), p);
            return p;
        });
        when(paymentRepository.findById(paymentId)).thenAnswer(inv -> Optional.ofNullable(store.get(paymentId)));
    }

    @Test
    void processPaymentReplaysExistingPaymentForMatchingIdempotencyKey() {
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        booking.setStatus(BookingStatus.CONFIRMED);
        Payment existing = new Payment(
                booking, "pay-req-1", "UPI", new BigDecimal("16500.00"),
                PaymentStatus.SUCCESS, "mock_txn_8821", "{\"upiId\":\"aarav@okaxis\"}"
        );
        ReflectionTestUtils.setField(existing, "id", "pay_5001");
        ReflectionTestUtils.setField(existing, "processedAt", Instant.parse("2026-12-01T18:16:05Z"));

        when(paymentRepository.findByIdempotencyKey("pay-req-1")).thenReturn(Optional.of(existing));

        PaymentResponse response = paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-req-1", Map.of("upiId", "aarav@okaxis"))
        );

        assertThat(response.paymentId()).isEqualTo("pay_5001");
        assertThat(response.bookingStatus()).isEqualTo("CONFIRMED");
        verifyNoInteractions(paymentGateway, bookingRepository, roomInventoryService);
    }

    @Test
    void processPaymentRejectsMismatchedIdempotencyKeyAndNonPendingBooking() {
        Booking booking = pendingBooking("bkg_9001", "16500.00");
        Payment existing = new Payment(
                booking, "pay-req-1", "UPI", new BigDecimal("16500.00"),
                PaymentStatus.SUCCESS, "mock_txn_8821", "{}"
        );
        when(paymentRepository.findByIdempotencyKey("pay-req-1")).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_OTHER",
                new PaymentRequest("UPI", "pay-req-1", Map.of("upiId", "aarav@okaxis"))
        )).isInstanceOf(ConflictException.class);

        booking.setStatus(BookingStatus.CONFIRMED);
        when(paymentRepository.findByIdempotencyKey("pay-req-2")).thenReturn(Optional.empty());
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));

        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_9001",
                new PaymentRequest("UPI", "pay-req-2", Map.of("upiId", "aarav@okaxis"))
        )).isInstanceOf(ConflictException.class);

        when(paymentRepository.findByIdempotencyKey("pay-req-3")).thenReturn(Optional.empty());
        when(bookingRepository.findById("bkg_missing")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> paymentService.processPayment(
                "bkg_missing",
                new PaymentRequest("UPI", "pay-req-3", Map.of("upiId", "aarav@okaxis"))
        )).isInstanceOf(ResourceNotFoundException.class);
    }

    private Booking pendingBooking(String bookingId, String amount) {
        User user = new User("Aarav", "aarav@example.com", "+91-9988776655");
        ReflectionTestUtils.setField(user, "id", "usr_01");
        Owner owner = new Owner("Leela", "owner@leela.example", "+91-9876543210");
        Property property = new Property(owner, "Hotel Leela", 5,
                new Address("X Marg", null, "banjara hills", "hyderabad", "500049"));
        ReflectionTestUtils.setField(property, "id", "prop_101");
        RoomType roomType = new RoomType("Deluxe King", 3, 10, new BigDecimal("5500.00"));
        ReflectionTestUtils.setField(roomType, "id", "rt_deluxe");

        Booking booking = new Booking(
                user,
                property,
                roomType,
                LocalDate.of(2026, 12, 10),
                LocalDate.of(2026, 12, 13),
                2,
                1,
                new BigDecimal(amount),
                BookingStatus.PENDING_PAYMENT
        );
        ReflectionTestUtils.setField(booking, "id", bookingId);
        return booking;
    }
}
