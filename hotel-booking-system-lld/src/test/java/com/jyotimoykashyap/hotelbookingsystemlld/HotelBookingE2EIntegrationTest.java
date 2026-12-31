package com.jyotimoykashyap.hotelbookingsystemlld;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddressDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.BookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateOwnerRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateOwnerResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateUserRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateUserResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.GuestDetailsDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.RoomTypeRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.BookingRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.CancellationRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.OwnerRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PaymentRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PropertyRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.UserRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentGateway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class HotelBookingE2EIntegrationTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JsonMapper jsonMapper;
    @MockitoSpyBean
    private PaymentGateway paymentGateway;

    @Autowired
    private CancellationRepository cancellationRepository;
    @Autowired
    private PaymentRepository paymentRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private RoomInventoryRepository roomInventoryRepository;
    @Autowired
    private PropertyRepository propertyRepository;
    @Autowired
    private OwnerRepository ownerRepository;
    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void cleanDatabase() {
        Mockito.clearInvocations(paymentGateway);
        cancellationRepository.deleteAll();
        paymentRepository.deleteAll();
        bookingRepository.deleteAll();
        roomInventoryRepository.deleteAll();
        propertyRepository.deleteAll();
        ownerRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void fullBookingLifecycleSearchBookPayIdempotencyAndCancelReleasesInventory() throws Exception {
        String ownerId = createOwner("Leela Hospitality Group", "owner@leela.example");
        AddPropertyResponse property = addProperty(ownerId, 2);
        String propertyId = property.propertyId();
        String roomTypeId = property.roomTypes().get(0).roomTypeId();
        String userId = createUser("Aarav Sharma", "aarav@example.com");

        LocalDate checkIn = LocalDate.now().plusDays(3);
        LocalDate checkOut = checkIn.plusDays(3);

        // 1. Search before booking: 2 rooms available
        SearchResponse initialSearch = search("Hyderabad", checkIn, checkOut, 2);
        assertThat(initialSearch.totalResults()).isEqualTo(1);
        assertThat(initialSearch.properties().get(0).availableRoomTypes().get(0).availableRooms()).isEqualTo(2);
        assertThat(initialSearch.properties().get(0).availableRoomTypes().get(0).totalPrice())
                .isEqualByComparingTo("16500.00");

        // 2. Book 1 room for 2 guests (1 primary + 1 co-guest without email/phone)
        BookingResponse booking = createBooking(userId, propertyId, roomTypeId, checkIn, checkOut);
        assertThat(booking.status()).isEqualTo("PENDING_PAYMENT");
        assertThat(booking.guests()).hasSize(2);
        assertThat(booking.totalAmount()).isEqualByComparingTo("16500.00");

        // 3. Search overlapping dates -> 1 left; search starting on checkOut -> all 2 available
        SearchResponse overlappingSearch = search("banjara hills", checkIn.plusDays(1), checkOut, 2);
        assertThat(overlappingSearch.properties().get(0).availableRoomTypes().get(0).availableRooms()).isEqualTo(1);

        SearchResponse nonOverlappingSearch = search("Hyderabad", checkOut, checkOut.plusDays(2), 2);
        assertThat(nonOverlappingSearch.properties().get(0).availableRoomTypes().get(0).availableRooms()).isEqualTo(2);

        // 4. Pay with UPI and verify idempotent replay returns same paymentId
        PaymentRequest paymentRequest = new PaymentRequest("UPI", "idem-e2e-1", Map.of("upiId", "aarav@okaxis"));
        PaymentResponse firstPayment = postJson(
                "/api/bookings/" + booking.bookingId() + "/payments", paymentRequest, 200, PaymentResponse.class
        );
        PaymentResponse replayedPayment = postJson(
                "/api/bookings/" + booking.bookingId() + "/payments", paymentRequest, 200, PaymentResponse.class
        );
        assertThat(firstPayment.paymentStatus()).isEqualTo("SUCCESS");
        assertThat(firstPayment.bookingStatus()).isEqualTo("CONFIRMED");
        assertThat(replayedPayment.paymentId()).isEqualTo(firstPayment.paymentId());

        // 5. Get booking verifies CONFIRMED state
        mockMvc.perform(get("/api/bookings/" + booking.bookingId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"));

        // 6. Cancel booking (3 days before check-in -> 80% refund tier) and verify inventory released
        mockMvc.perform(post("/api/bookings/" + booking.bookingId() + "/cancel")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(new CancelBookingRequest("Plans changed"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookingStatus").value("CANCELLED"))
                .andExpect(jsonPath("$.refundPercentage").value(80))
                .andExpect(jsonPath("$.refundAmount").value(13200.0))
                .andExpect(jsonPath("$.inventoryReleased").value(true));

        SearchResponse afterCancelSearch = search("Hyderabad", checkIn, checkOut, 2);
        assertThat(afterCancelSearch.properties().get(0).availableRoomTypes().get(0).availableRooms()).isEqualTo(2);
    }

    @Test
    void doubleBookingIsBlockedAndPaymentFailureReleasesInventoryForNextBooking() throws Exception {
        String ownerId = createOwner("Single Room Owner", "single@hotel.example");
        AddPropertyResponse property = addProperty(ownerId, 1);
        String propertyId = property.propertyId();
        String roomTypeId = property.roomTypes().get(0).roomTypeId();
        String userId = createUser("Diya", "diya@example.com");

        LocalDate checkIn = LocalDate.now().plusDays(10);
        LocalDate checkOut = checkIn.plusDays(2);

        BookingResponse firstBooking = createBooking(userId, propertyId, roomTypeId, checkIn, checkOut);

        // Second overlapping booking fails with 409 Conflict
        CreateBookingRequest secondRequest = bookingRequest(userId, propertyId, roomTypeId, checkIn, checkOut);
        mockMvc.perform(post("/api/bookings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(secondRequest)))
                .andExpect(status().isConflict());

        // Simulated payment failure transitions to PAYMENT_FAILED and releases the held room
        PaymentResponse failedPayment = postJson(
                "/api/bookings/" + firstBooking.bookingId() + "/payments",
                new PaymentRequest("CARD", "idem-fail-1", Map.of("cardToken", "tok_visa_4242", "simulateFailure", true)),
                200,
                PaymentResponse.class
        );
        assertThat(failedPayment.paymentStatus()).isEqualTo("FAILED");
        assertThat(failedPayment.bookingStatus()).isEqualTo("PAYMENT_FAILED");

        // Same dates are bookable again
        BookingResponse rebooked = createBooking(userId, propertyId, roomTypeId, checkIn, checkOut);
        assertThat(rebooked.status()).isEqualTo("PENDING_PAYMENT");
    }

    @Test
    void concurrentBookingsForLastRoomAllowOnlyOneSuccess() throws Exception {
        String ownerId = createOwner("Race Owner", "race@hotel.example");
        AddPropertyResponse property = addProperty(ownerId, 1);
        String propertyId = property.propertyId();
        String roomTypeId = property.roomTypes().get(0).roomTypeId();
        String user1 = createUser("User One", "u1@example.com");
        String user2 = createUser("User Two", "u2@example.com");

        LocalDate checkIn = LocalDate.now().plusDays(15);
        LocalDate checkOut = checkIn.plusDays(1);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);

        Future<Integer> status1 = pool.submit(() -> submitConcurrentBooking(user1, propertyId, roomTypeId, checkIn, checkOut, ready, start));
        Future<Integer> status2 = pool.submit(() -> submitConcurrentBooking(user2, propertyId, roomTypeId, checkIn, checkOut, ready, start));

        ready.await();
        start.countDown();

        List<Integer> statuses = List.of(status1.get(), status2.get());
        pool.shutdown();

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
    }

    @Test
    void concurrentPaymentsWithDifferentIdempotencyKeysChargeGatewayOnlyOnce() throws Exception {
        String ownerId = createOwner("Pay Race Owner", "payrace@hotel.example");
        AddPropertyResponse property = addProperty(ownerId, 2);
        String userId = createUser("Pay Race User", "payraceuser@example.com");

        LocalDate checkIn = LocalDate.now().plusDays(12);
        BookingResponse booking = createBooking(
                userId, property.propertyId(), property.roomTypes().get(0).roomTypeId(), checkIn, checkIn.plusDays(1)
        );

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);

        Future<Integer> status1 = pool.submit(() -> submitConcurrentPayment(booking.bookingId(), "key-race-1", ready, start));
        Future<Integer> status2 = pool.submit(() -> submitConcurrentPayment(booking.bookingId(), "key-race-2", ready, start));

        ready.await();
        start.countDown();

        List<Integer> statuses = List.of(status1.get(), status2.get());
        pool.shutdown();

        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        verify(paymentGateway, times(1)).charge(any(), any(), any());
    }

    @Test
    void validationAndDomainErrorsReturnStandardErrorResponse() throws Exception {
        mockMvc.perform(post("/api/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"\",\"email\":\"not-an-email\",\"phone\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.path").value("/api/users"));

        mockMvc.perform(get("/api/bookings/missing-id"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.path").value("/api/bookings/missing-id"));

        mockMvc.perform(post("/api/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Aarav\", bad_json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Malformed JSON request or invalid field format"))
                .andExpect(jsonPath("$.path").value("/api/users"));

        mockMvc.perform(get("/api/search")
                        .param("q", "")
                        .param("from", "2026-12-10")
                        .param("to", "2026-12-12")
                        .param("guests", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        mockMvc.perform(get("/api/search").param("q", "hyderabad"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        mockMvc.perform(get("/api/search")
                        .param("q", "hyderabad")
                        .param("from", "invalid-date")
                        .param("to", "2026-12-12")
                        .param("guests", "2"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        mockMvc.perform(delete("/api/bookings/missing-id"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.status").value(405));
    }

    private int submitConcurrentBooking(
            String userId,
            String propertyId,
            String roomTypeId,
            LocalDate checkIn,
            LocalDate checkOut,
            CountDownLatch ready,
            CountDownLatch start
    ) throws Exception {
        CreateBookingRequest request = bookingRequest(userId, propertyId, roomTypeId, checkIn, checkOut);
        String json = jsonMapper.writeValueAsString(request);
        ready.countDown();
        start.await();
        return mockMvc.perform(post("/api/bookings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    private int submitConcurrentPayment(
            String bookingId,
            String idempotencyKey,
            CountDownLatch ready,
            CountDownLatch start
    ) throws Exception {
        String json = jsonMapper.writeValueAsString(
                new PaymentRequest("UPI", idempotencyKey, Map.of("upiId", "aarav@okaxis"))
        );
        ready.countDown();
        start.await();
        return mockMvc.perform(post("/api/bookings/" + bookingId + "/payments")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    private String createOwner(String name, String email) throws Exception {
        return postJson(
                "/api/owners",
                new CreateOwnerRequest(name, email, "+91-9876543210"),
                201,
                CreateOwnerResponse.class
        ).ownerId();
    }

    private AddPropertyResponse addProperty(String ownerId, int inventory) throws Exception {
        AddPropertyRequest request = new AddPropertyRequest(
                "Hotel Leela Palace",
                5,
                new AddressDto("X Marg", "Near Gym", "Banjara Hills", "Hyderabad", "500049"),
                List.of("WIFI", "POOL", "PARKING"),
                List.of(new RoomTypeRequest("Deluxe King", 3, inventory, new BigDecimal("5500.00"), List.of("AC", "TV")))
        );
        return postJson("/api/owners/" + ownerId + "/properties", request, 201, AddPropertyResponse.class);
    }

    private String createUser(String name, String email) throws Exception {
        return postJson(
                "/api/users",
                new CreateUserRequest(name, email, "+91-9988776655"),
                201,
                CreateUserResponse.class
        ).userId();
    }

    private BookingResponse createBooking(
            String userId, String propertyId, String roomTypeId, LocalDate checkIn, LocalDate checkOut
    ) throws Exception {
        return postJson(
                "/api/bookings",
                bookingRequest(userId, propertyId, roomTypeId, checkIn, checkOut),
                201,
                BookingResponse.class
        );
    }

    private CreateBookingRequest bookingRequest(
            String userId, String propertyId, String roomTypeId, LocalDate checkIn, LocalDate checkOut
    ) {
        return new CreateBookingRequest(
                userId,
                propertyId,
                roomTypeId,
                checkIn,
                checkOut,
                1,
                List.of(
                        new GuestDetailsDto("Aarav Sharma", "aarav@example.com", "+91-9988776655", true),
                        new GuestDetailsDto("Diya Sharma", null, null, false)
                )
        );
    }

    private SearchResponse search(String query, LocalDate from, LocalDate to, int guests) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/search")
                        .param("q", query)
                        .param("from", from.toString())
                        .param("to", to.toString())
                        .param("guests", String.valueOf(guests))
                        .param("minPrice", "2000")
                        .param("maxPrice", "8000")
                        .param("starRating", "4")
                        .param("amenities", "WIFI,POOL"))
                .andExpect(status().isOk())
                .andReturn();
        return jsonMapper.readValue(result.getResponse().getContentAsString(), SearchResponse.class);
    }

    private <T> T postJson(String url, Object body, int expectedStatus, Class<T> responseType) throws Exception {
        MvcResult result = mockMvc.perform(post(url)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(body)))
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return jsonMapper.readValue(result.getResponse().getContentAsString(), responseType);
    }
}
