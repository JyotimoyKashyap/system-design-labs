package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Abstraction over third-party payment gateway integrations.
 */
public interface PaymentGateway {

    GatewayResult charge(String method, BigDecimal amount, Map<String, Object> details);

    record GatewayResult(
            PaymentStatus status,
            String gatewayReference
    ) {
    }
}
