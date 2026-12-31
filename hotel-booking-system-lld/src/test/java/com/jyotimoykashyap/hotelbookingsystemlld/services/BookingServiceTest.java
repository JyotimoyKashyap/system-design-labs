package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.BookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.GuestDetailsDto;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Address;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingGuest;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Cancellation;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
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
import com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation.TieredCancellationPolicy;
import com.jyotimoykashyap.hotelbookingsystemlld.services.pricing.BaseFlatPricingStrategy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BookingServiceTest {

    @Mock
    private BookingRepository bookingRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private PropertyRepository propertyRepository;
    @Mock
    private RoomTypeRepository roomTypeRepository;
    @Mock
    private CancellationRepository cancellationRepository;
    @Mock
    private RoomInventoryService roomInventoryService;

    private BookingService bookingService;

    @BeforeEach
    void setUp() {
        TransactionTemplate immediateTx = new TransactionTemplate() {
            @Override
            public <T> T execute(TransactionCallback<T> action) {
                return action.doInTransaction(new SimpleTransactionStatus());
            }
        };
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-05T10:00:00Z"), ZoneOffset.UTC);

        bookingService = new BookingService(
                bookingRepository,
                userRepository,
                propertyRepository,
                roomTypeRepository,
                cancellationRepository,
                roomInventoryService,
                new TieredCancellationPolicy(),
                new BaseFlatPricingStrategy(),
                immediateTx,
                fixedClock
        );
    }

    @Test
    void createBookingHoldsInventoryAndSavesMultipleGuests() {
        User user = user("usr_01");
        Property property = property("prop_101");
        RoomType roomType = roomType("rt_deluxe", 3, "5500.00");

        when(userRepository.findById("usr_01")).thenReturn(Optional.of(user));
        when(propertyRepository.findById("prop_101")).thenReturn(Optional.of(property));
        when(roomTypeRepository.findByIdAndPropertyId("rt_deluxe", "prop_101")).thenReturn(Optional.of(roomType));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> {
            Booking b = inv.getArgument(0);
            ReflectionTestUtils.setField(b, "id", "bkg_9001");
            ReflectionTestUtils.setField(b, "createdAt", Instant.parse("2026-12-05T10:00:00Z"));
            return b;
        });

        LocalDate checkIn = LocalDate.of(2026, 12, 10);
        LocalDate checkOut = LocalDate.of(2026, 12, 13);
        CreateBookingRequest request = new CreateBookingRequest(
                "usr_01",
                "prop_101",
                "rt_deluxe",
                checkIn,
                checkOut,
                1,
                List.of(
                        new GuestDetailsDto("Aarav Sharma", "aarav@example.com", "+91-9988776655", true),
                        new GuestDetailsDto("Diya Sharma", null, null, false)
                )
        );

        BookingResponse response = bookingService.createBooking(request);

        assertThat(response.bookingId()).isEqualTo("bkg_9001");
        assertThat(response.userId()).isEqualTo("usr_01");
        assertThat(response.status()).isEqualTo("PENDING_PAYMENT");
        assertThat(response.totalAmount()).isEqualByComparingTo("16500.00");
        assertThat(response.guests()).hasSize(2);
        assertThat(response.guests().get(1).email()).isNull();

        verify(roomInventoryService).holdRooms(roomType, checkIn, checkOut, 1);
    }

    @Test
    void createBookingRequiresPrimaryGuestContactAndRoomCapacity() {
        LocalDate checkIn = LocalDate.of(2026, 12, 10);
        LocalDate checkOut = LocalDate.of(2026, 12, 12);

        CreateBookingRequest missingPrimary = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", checkIn, checkOut, 1,
                List.of(new GuestDetailsDto("Aarav", null, null, true))
        );
        assertThatThrownBy(() -> bookingService.createBooking(missingPrimary))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("primary guest");
        verifyNoInteractions(bookingRepository, roomInventoryService);

        User user = user("usr_01");
        Property property = property("prop_101");
        RoomType roomType = roomType("rt_deluxe", 1, "5000.00");
        when(userRepository.findById("usr_01")).thenReturn(Optional.of(user));
        when(propertyRepository.findById("prop_101")).thenReturn(Optional.of(property));
        when(roomTypeRepository.findByIdAndPropertyId("rt_deluxe", "prop_101")).thenReturn(Optional.of(roomType));

        CreateBookingRequest tooManyGuests = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", checkIn, checkOut, 1,
                List.of(
                        new GuestDetailsDto("Aarav", "a@b.com", "123", true),
                        new GuestDetailsDto("Diya", null, null, false)
                )
        );
        assertThatThrownBy(() -> bookingService.createBooking(tooManyGuests))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("accommodate at most 1 guests");
    }

    @Test
    void createBookingRetriesOnOptimisticLockConflictAndFailsAfterMaxAttempts() {
        User user = user("usr_01");
        Property property = property("prop_101");
        RoomType roomType = roomType("rt_deluxe", 3, "5000.00");

        when(userRepository.findById("usr_01")).thenReturn(Optional.of(user));
        when(propertyRepository.findById("prop_101")).thenReturn(Optional.of(property));
        when(roomTypeRepository.findByIdAndPropertyId("rt_deluxe", "prop_101")).thenReturn(Optional.of(roomType));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));

        LocalDate checkIn = LocalDate.of(2026, 12, 10);
        LocalDate checkOut = LocalDate.of(2026, 12, 11);
        CreateBookingRequest request = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", checkIn, checkOut, 1,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );

        doThrow(new OptimisticLockingFailureException("stale version"))
                .doNothing()
                .when(roomInventoryService).holdRooms(roomType, checkIn, checkOut, 1);

        BookingResponse response = bookingService.createBooking(request);
        assertThat(response.status()).isEqualTo("PENDING_PAYMENT");
        verify(roomInventoryService, times(2)).holdRooms(roomType, checkIn, checkOut, 1);

        doThrow(new OptimisticLockingFailureException("always stale"))
                .when(roomInventoryService).holdRooms(roomType, checkIn, checkOut, 1);

        assertThatThrownBy(() -> bookingService.createBooking(request))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("Concurrent inventory update conflict");
    }

    @Test
    void createBookingCapacityCheckDoesNotOverflowOnLargeRoomsRequested() {
        User user = user("usr_01");
        Property property = property("prop_101");
        RoomType roomType = roomType("rt_deluxe", 3, "1.00");

        when(userRepository.findById("usr_01")).thenReturn(Optional.of(user));
        when(propertyRepository.findById("prop_101")).thenReturn(Optional.of(property));
        when(roomTypeRepository.findByIdAndPropertyId("rt_deluxe", "prop_101")).thenReturn(Optional.of(roomType));

        LocalDate checkIn = LocalDate.of(2026, 12, 10);
        LocalDate checkOut = LocalDate.of(2026, 12, 11);
        // 1_431_655_766 * 3 wraps to 2 in 32-bit int, which would falsely reject 3 guests without long math
        int overflowRooms = 1_431_655_766;
        doThrow(new ConflictException("Insufficient inventory"))
                .when(roomInventoryService).holdRooms(roomType, checkIn, checkOut, overflowRooms);

        CreateBookingRequest request = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", checkIn, checkOut, overflowRooms,
                List.of(
                        new GuestDetailsDto("Aarav", "a@b.com", "123", true),
                        new GuestDetailsDto("Diya", null, null, false),
                        new GuestDetailsDto("Rohan", null, null, false)
                )
        );

        assertThatThrownBy(() -> bookingService.createBooking(request))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("Insufficient inventory");
    }

    @Test
    void createBookingRejectsPastCheckInAndExcessiveStayDuration() {
        LocalDate pastDate = LocalDate.of(2026, 12, 4);
        CreateBookingRequest pastRequest = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", pastDate, pastDate.plusDays(2), 1,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );
        assertThatThrownBy(() -> bookingService.createBooking(pastRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("past");

        LocalDate future = LocalDate.of(2026, 12, 10);
        CreateBookingRequest tooLongRequest = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", future, future.plusDays(91), 1,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );
        assertThatThrownBy(() -> bookingService.createBooking(tooLongRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("90 nights");

        verifyNoInteractions(bookingRepository, roomInventoryService);
    }

    @Test
    void createBookingRejectsTotalAmountExceedingDecimalPrecision() {
        User user = user("usr_01");
        Property property = property("prop_101");
        RoomType expensive = roomType("rt_royal", 3, "10000000.00");

        when(userRepository.findById("usr_01")).thenReturn(Optional.of(user));
        when(propertyRepository.findById("prop_101")).thenReturn(Optional.of(property));
        when(roomTypeRepository.findByIdAndPropertyId("rt_royal", "prop_101")).thenReturn(Optional.of(expensive));

        LocalDate checkIn = LocalDate.of(2026, 12, 10);
        // 10_000_000 * 30 nights * 40 rooms = 12_000_000_000 > DECIMAL(12, 2) max 9_999_999_999.99
        CreateBookingRequest request = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_royal", checkIn, checkIn.plusDays(30), 40,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );

        assertThatThrownBy(() -> bookingService.createBooking(request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("maximum supported amount");

        verifyNoInteractions(roomInventoryService);
    }

    @Test
    void getBookingReturnsBookingDetailsAndThrowsNotFoundWhenMissing() {
        Booking booking = confirmedBooking("bkg_9001", LocalDate.of(2026, 12, 10), "16500.00");
        ReflectionTestUtils.setField(booking, "createdAt", Instant.parse("2026-12-05T10:00:00Z"));
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));

        BookingResponse found = bookingService.getBooking("bkg_9001");
        assertThat(found.bookingId()).isEqualTo("bkg_9001");
        assertThat(found.userId()).isEqualTo("usr_01");
        assertThat(found.propertyId()).isEqualTo("prop_101");
        assertThat(found.roomTypeId()).isEqualTo("rt_deluxe");
        assertThat(found.status()).isEqualTo("CONFIRMED");
        assertThat(found.guests()).hasSize(1);

        when(bookingRepository.findById("missing")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> bookingService.getBooking("missing"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void createBookingHandlesMissingEntitiesBoundaryValuesAndBlankGuestFields() {
        LocalDate checkIn = LocalDate.of(2026, 12, 5); // exact today allowed
        CreateBookingRequest missingUser = new CreateBookingRequest(
                "usr_missing", "prop_101", "rt_deluxe", checkIn, checkIn.plusDays(1), 1,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );
        when(userRepository.findById("usr_missing")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> bookingService.createBooking(missingUser))
                .isInstanceOf(ResourceNotFoundException.class);

        User user = user("usr_01");
        when(userRepository.findById("usr_01")).thenReturn(Optional.of(user));
        when(propertyRepository.findById("prop_missing")).thenReturn(Optional.empty());
        CreateBookingRequest missingProp = new CreateBookingRequest(
                "usr_01", "prop_missing", "rt_deluxe", checkIn, checkIn.plusDays(1), 1,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );
        assertThatThrownBy(() -> bookingService.createBooking(missingProp))
                .isInstanceOf(ResourceNotFoundException.class);

        Property property = property("prop_101");
        when(propertyRepository.findById("prop_101")).thenReturn(Optional.of(property));
        when(roomTypeRepository.findByIdAndPropertyId("rt_missing", "prop_101")).thenReturn(Optional.empty());
        CreateBookingRequest missingRt = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_missing", checkIn, checkIn.plusDays(1), 1,
                List.of(new GuestDetailsDto("Aarav", "a@b.com", "123", true))
        );
        assertThatThrownBy(() -> bookingService.createBooking(missingRt))
                .isInstanceOf(ResourceNotFoundException.class);

        // Exact capacity (2 guests == 1 room * 2 maxGuests) and blank co-guest email/phone -> null
        RoomType exactRt = roomType("rt_deluxe", 2, "5000.00");
        when(roomTypeRepository.findByIdAndPropertyId("rt_deluxe", "prop_101")).thenReturn(Optional.of(exactRt));
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        // Also verify DataIntegrityViolationException retry works on attempt 1 -> success on attempt 2
        doThrow(new DataIntegrityViolationException("unique key"))
                .doNothing()
                .when(roomInventoryService).holdRooms(exactRt, checkIn, checkIn.plusDays(90), 1);

        BookingResponse ok = bookingService.createBooking(new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", checkIn, checkIn.plusDays(90), 1,
                List.of(
                        new GuestDetailsDto(" Aarav ", "a@b.com", "123", true),
                        new GuestDetailsDto("Diya", "   ", "   ", false)
                )
        ));
        assertThat(ok.guests().get(1).email()).isNull();
        assertThat(ok.guests().get(1).phone()).isNull();

        // Primary guest with blank email -> rejected
        CreateBookingRequest blankPrimaryEmail = new CreateBookingRequest(
                "usr_01", "prop_101", "rt_deluxe", checkIn, checkIn.plusDays(1), 1,
                List.of(new GuestDetailsDto("Aarav", "   ", "123", true))
        );
        assertThatThrownBy(() -> bookingService.createBooking(blankPrimaryEmail))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void cancelBookingHandlesMissingDuplicateCancellationAndPendingBookingWithBlankReason() {
        when(bookingRepository.findById("missing")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> bookingService.cancelBooking("missing", null))
                .isInstanceOf(ResourceNotFoundException.class);

        Booking pending = confirmedBooking("bkg_pending", LocalDate.of(2026, 12, 10), "5000.00");
        pending.setStatus(BookingStatus.PENDING_PAYMENT);
        when(bookingRepository.findById("bkg_pending")).thenReturn(Optional.of(pending));
        when(cancellationRepository.existsByBookingId("bkg_pending")).thenReturn(true);
        assertThatThrownBy(() -> bookingService.cancelBooking("bkg_pending", null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already cancelled");

        when(cancellationRepository.existsByBookingId("bkg_pending")).thenReturn(false);
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        when(cancellationRepository.save(any(Cancellation.class))).thenAnswer(inv -> inv.getArgument(0));

        CancelBookingResponse response = bookingService.cancelBooking("bkg_pending", new CancelBookingRequest("   "));
        assertThat(response.bookingStatus()).isEqualTo("CANCELLED");
        assertThat(response.refundPercentage()).isZero();

        ArgumentCaptor<Cancellation> captor = ArgumentCaptor.forClass(Cancellation.class);
        verify(cancellationRepository).save(captor.capture());
        assertThat(captor.getValue().getReason()).isNull();
    }

    @Test
    void cancelBookingAppliesPolicyReleasesInventoryAndMarksCancelled() {
        Booking booking = confirmedBooking("bkg_9001", LocalDate.of(2026, 12, 10), "16500.00");
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));
        when(cancellationRepository.existsByBookingId("bkg_9001")).thenReturn(false);
        when(bookingRepository.save(any(Booking.class))).thenAnswer(inv -> inv.getArgument(0));
        when(cancellationRepository.save(any(Cancellation.class))).thenAnswer(inv -> {
            Cancellation c = inv.getArgument(0);
            ReflectionTestUtils.setField(c, "cancelledAt", Instant.parse("2026-12-05T10:00:00Z"));
            return c;
        });

        CancelBookingResponse response = bookingService.cancelBooking(
                "bkg_9001", new CancelBookingRequest("Change of plans")
        );

        assertThat(response.bookingId()).isEqualTo("bkg_9001");
        assertThat(response.bookingStatus()).isEqualTo("CANCELLED");
        assertThat(response.refundAmount()).isEqualByComparingTo("13200.00");
        assertThat(response.refundPercentage()).isEqualTo(80);
        assertThat(response.policyApplied()).isEqualTo("20_PERCENT_FEE_WITHIN_7_DAYS");
        assertThat(response.inventoryReleased()).isTrue();

        verify(roomInventoryService).releaseRooms(
                "rt_deluxe", LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 13), 1
        );
    }

    @Test
    void cancelBookingRejectsAlreadyCancelledBooking() {
        Booking booking = confirmedBooking("bkg_9001", LocalDate.of(2026, 12, 10), "16500.00");
        booking.setStatus(BookingStatus.CANCELLED);
        when(bookingRepository.findById("bkg_9001")).thenReturn(Optional.of(booking));

        assertThatThrownBy(() -> bookingService.cancelBooking("bkg_9001", null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("CANCELLED");

        verifyNoInteractions(roomInventoryService, cancellationRepository);
    }

    private User user(String id) {
        User user = new User("Aarav", "aarav@example.com", "+91-9988776655");
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }

    private Property property(String id) {
        Owner owner = new Owner("Leela", "owner@leela.example", "+91-9876543210");
        Property property = new Property(
                owner, "Hotel Leela", 5, new Address("X Marg", null, "banjara hills", "hyderabad", "500049")
        );
        ReflectionTestUtils.setField(property, "id", id);
        return property;
    }

    private RoomType roomType(String id, int maxGuests, String price) {
        RoomType rt = new RoomType("Deluxe King", maxGuests, 10, new BigDecimal(price));
        ReflectionTestUtils.setField(rt, "id", id);
        return rt;
    }

    private Booking confirmedBooking(String id, LocalDate checkIn, String totalAmount) {
        Booking booking = new Booking(
                user("usr_01"),
                property("prop_101"),
                roomType("rt_deluxe", 3, "5500.00"),
                checkIn,
                checkIn.plusDays(3),
                2,
                1,
                new BigDecimal(totalAmount),
                BookingStatus.CONFIRMED
        );
        booking.addGuest(new BookingGuest("Aarav", "aarav@example.com", "+91-9988776655", true));
        ReflectionTestUtils.setField(booking, "id", id);
        return booking;
    }
}
