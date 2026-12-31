package com.jyotimoykashyap.hotelbookingsystemlld.controllers;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.PaymentResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.services.PaymentService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/bookings/{bookingId}/payments")
public class PaymentController {

    private final PaymentService paymentService;

    public PaymentController(PaymentService paymentService) {
        this.paymentService = paymentService;
    }

    @PostMapping
    public ResponseEntity<PaymentResponse> processPayment(
            @PathVariable String bookingId,
            @Valid @RequestBody PaymentRequest request
    ) {
        return ResponseEntity.ok(paymentService.processPayment(bookingId, request));
    }
}
