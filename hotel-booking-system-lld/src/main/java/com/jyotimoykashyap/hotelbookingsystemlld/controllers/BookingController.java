package com.jyotimoykashyap.hotelbookingsystemlld.controllers;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.BookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CancelBookingResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateBookingRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.services.BookingService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/bookings")
public class BookingController {

    private final BookingService bookingService;

    public BookingController(BookingService bookingService) {
        this.bookingService = bookingService;
    }

    @PostMapping
    public ResponseEntity<BookingResponse> createBooking(@Valid @RequestBody CreateBookingRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(bookingService.createBooking(request));
    }

    @GetMapping("/{bookingId}")
    public ResponseEntity<BookingResponse> getBooking(@PathVariable String bookingId) {
        return ResponseEntity.ok(bookingService.getBooking(bookingId));
    }

    @PostMapping("/{bookingId}/cancel")
    public ResponseEntity<CancelBookingResponse> cancelBooking(
            @PathVariable String bookingId,
            @RequestBody(required = false) CancelBookingRequest request
    ) {
        return ResponseEntity.ok(bookingService.cancelBooking(bookingId, request));
    }
}
