package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.BookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.GuestDetailsDto;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingGuest;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Cancellation;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.User;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ResourceNotFoundException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.BookingRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.CancellationRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PropertyRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomTypeRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.UserRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation.CancellationPolicy;
import com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation.CancellationPolicy.RefundCalculation;
import com.jyotimoykashyap.hotelbookingsystemlld.services.pricing.PricingStrategy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.function.Supplier;

@Service
public class BookingService {

    private static final int MAX_INVENTORY_RETRY_ATTEMPTS = 3;
    private static final BigDecimal MAX_BOOKING_TOTAL_AMOUNT = new BigDecimal("9999999999.99");

    private final BookingRepository bookingRepository;
    private final UserRepository userRepository;
    private final PropertyRepository propertyRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final CancellationRepository cancellationRepository;
    private final RoomInventoryService roomInventoryService;
    private final CancellationPolicy cancellationPolicy;
    private final PricingStrategy pricingStrategy;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    @Autowired
    public BookingService(
            BookingRepository bookingRepository,
            UserRepository userRepository,
            PropertyRepository propertyRepository,
            RoomTypeRepository roomTypeRepository,
            CancellationRepository cancellationRepository,
            RoomInventoryService roomInventoryService,
            CancellationPolicy cancellationPolicy,
            PricingStrategy pricingStrategy,
            TransactionTemplate transactionTemplate
    ) {
        this(
                bookingRepository,
                userRepository,
                propertyRepository,
                roomTypeRepository,
                cancellationRepository,
                roomInventoryService,
                cancellationPolicy,
                pricingStrategy,
                transactionTemplate,
                Clock.systemUTC()
        );
    }

    BookingService(
            BookingRepository bookingRepository,
            UserRepository userRepository,
            PropertyRepository propertyRepository,
            RoomTypeRepository roomTypeRepository,
            CancellationRepository cancellationRepository,
            RoomInventoryService roomInventoryService,
            CancellationPolicy cancellationPolicy,
            PricingStrategy pricingStrategy,
            TransactionTemplate transactionTemplate,
            Clock clock
    ) {
        this.bookingRepository = bookingRepository;
        this.userRepository = userRepository;
        this.propertyRepository = propertyRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.cancellationRepository = cancellationRepository;
        this.roomInventoryService = roomInventoryService;
        this.cancellationPolicy = cancellationPolicy;
        this.pricingStrategy = pricingStrategy;
        this.transactionTemplate = transactionTemplate;
        this.clock = clock;
    }

    /**
     * Validates booking criteria, atomically holds per-night inventory with optimistic lock retries,
     * and creates a {@code PENDING_PAYMENT} booking with its guest snapshots.
     */
    public BookingResponse createBooking(CreateBookingRequest request) {
        validateBookingRequest(request);

        return executeWithRetry(() -> transactionTemplate.execute(status -> {
            User user = userRepository.findById(request.userId())
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + request.userId()));
            Property property = propertyRepository.findById(request.propertyId())
                    .orElseThrow(() -> new ResourceNotFoundException("Property not found: " + request.propertyId()));
            RoomType roomType = roomTypeRepository.findByIdAndPropertyId(request.roomTypeId(), property.getId())
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "RoomType '" + request.roomTypeId() + "' not found for property '" + property.getId() + "'"
                    ));

            int guestCount = request.guests().size();
            roomType.ensureCanAccommodate(request.roomsRequested(), guestCount);

            BigDecimal totalAmount = pricingStrategy.calculateTotal(
                    roomType, request.checkIn(), request.checkOut(), request.roomsRequested()
            );
            if (totalAmount.compareTo(MAX_BOOKING_TOTAL_AMOUNT) > 0) {
                throw new IllegalArgumentException("Booking totalAmount exceeds maximum supported amount");
            }

            roomInventoryService.holdRooms(
                    roomType, request.checkIn(), request.checkOut(), request.roomsRequested()
            );

            Booking booking = new Booking(
                    user,
                    property,
                    roomType,
                    request.checkIn(),
                    request.checkOut(),
                    guestCount,
                    request.roomsRequested(),
                    totalAmount,
                    BookingStatus.PENDING_PAYMENT
            );
            for (GuestDetailsDto guestDto : request.guests()) {
                booking.addGuest(new BookingGuest(
                        guestDto.name().trim(),
                        TextNormalizer.trimToNull(guestDto.email()),
                        TextNormalizer.trimToNull(guestDto.phone()),
                        guestDto.isPrimary()
                ));
            }

            Booking saved = bookingRepository.save(booking);
            return toBookingResponse(saved);
        }));
    }

    @Transactional(readOnly = true)
    public BookingResponse getBooking(String bookingId) {
        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));
        return toBookingResponse(booking);
    }

    /**
     * Cancels an active booking, applies the pluggable refund policy, and releases held inventory.
     */
    public CancelBookingResponse cancelBooking(String bookingId, CancelBookingRequest request) {
        return executeWithRetry(() -> transactionTemplate.execute(status -> {
            Booking booking = bookingRepository.findById(bookingId)
                    .orElseThrow(() -> new ResourceNotFoundException("Booking not found: " + bookingId));

            booking.ensureCancellable();
            if (cancellationRepository.existsByBookingId(bookingId)) {
                throw new ConflictException("Booking '" + bookingId + "' is already cancelled");
            }

            RefundCalculation refund = cancellationPolicy.calculateRefund(booking, LocalDate.now(clock));

            roomInventoryService.releaseRooms(
                    booking.getRoomType().getId(),
                    booking.getCheckIn(),
                    booking.getCheckOut(),
                    booking.getRoomsBooked()
            );

            booking.cancel();
            bookingRepository.save(booking);

            String reason = request == null ? null : TextNormalizer.trimToNull(request.reason());
            Cancellation cancellation = cancellationRepository.save(new Cancellation(
                    booking,
                    reason,
                    refund.refundAmount(),
                    refund.refundPercentage(),
                    refund.policyApplied(),
                    true
            ));

            return new CancelBookingResponse(
                    booking.getId(),
                    booking.getStatus().name(),
                    cancellation.getRefundAmount(),
                    cancellation.getRefundPercentage(),
                    cancellation.getPolicyApplied(),
                    cancellation.isInventoryReleased(),
                    cancellation.getCancelledAt()
            );
        }));
    }

    /**
     * Retries a transactional inventory operation outside the {@link TransactionTemplate} boundary
     * so each retry gets a fresh transaction and reads newly committed state.
     *
     * <p>Handles two concurrent-write races:
     * <ul>
     *   <li>{@link OptimisticLockingFailureException}: concurrent {@code UPDATE} on an existing
     *       {@code room_inventory} row guarded by {@code @Version}.</li>
     *   <li>{@link DataIntegrityViolationException}: concurrent first-time {@code INSERT} on
     *       {@code uk_room_inventory_type_date} (or concurrent double-cancel hitting
     *       {@code uk_cancellations_booking}).</li>
     * </ul>
     * Business-level conflicts (such as {@link ConflictException} for sold-out dates) are not caught
     * and fail immediately without retrying.
     */
    private <T> T executeWithRetry(Supplier<T> operation) {
        for (int attempt = 1; attempt < MAX_INVENTORY_RETRY_ATTEMPTS; attempt++) {
            try {
                return operation.get();
            } catch (OptimisticLockingFailureException | DataIntegrityViolationException ignored) {
                // Retry in a fresh transaction
            }
        }
        try {
            return operation.get();
        } catch (OptimisticLockingFailureException | DataIntegrityViolationException ex) {
            throw new ConflictException("Concurrent inventory update conflict; please retry");
        }
    }

    private void validateBookingRequest(CreateBookingRequest request) {
        StayDateValidator.validateStayDates(request.checkIn(), request.checkOut(), clock);
        if (request.guests() == null || request.guests().isEmpty()) {
            throw new IllegalArgumentException("At least one guest is required");
        }
        boolean hasPrimaryWithContact = request.guests().stream()
                .anyMatch(g -> g.isPrimary()
                        && !TextNormalizer.isBlank(g.email())
                        && !TextNormalizer.isBlank(g.phone()));
        if (!hasPrimaryWithContact) {
            throw new IllegalArgumentException("At least one primary guest with email and phone is required");
        }
    }

    private BookingResponse toBookingResponse(Booking booking) {
        List<GuestDetailsDto> guestDtos = booking.getGuests().stream()
                .map(g -> new GuestDetailsDto(g.getName(), g.getEmail(), g.getPhone(), g.isPrimary()))
                .toList();

        return new BookingResponse(
                booking.getId(),
                booking.getUser().getId(),
                booking.getProperty().getId(),
                booking.getRoomType().getId(),
                booking.getStatus().name(),
                booking.getCheckIn(),
                booking.getCheckOut(),
                booking.getRoomsBooked(),
                guestDtos,
                booking.getTotalAmount(),
                booking.getCreatedAt()
        );
    }
}
