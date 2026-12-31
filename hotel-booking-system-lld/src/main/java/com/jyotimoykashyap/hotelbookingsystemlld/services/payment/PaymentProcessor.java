package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Strategy interface for handling a specific payment method (e.g. CARD, UPI, WALLET).
 */
public interface PaymentProcessor {

    String methodName();

    default void validate(Map<String, Object> details) {
    }

    default Map<String, Object> sanitizeDetails(Map<String, Object> details) {
        return Map.of();
    }

    PaymentResult process(BigDecimal amount, Map<String, Object> details);

    record PaymentResult(
            PaymentStatus status,
            String gatewayReference
    ) {
    }
}
