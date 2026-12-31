package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

@Component
public class MockPaymentGateway implements PaymentGateway {

    @Override
    public GatewayResult charge(String method, BigDecimal amount, Map<String, Object> details) {
        String ref = "mock_txn_" + UUID.randomUUID().toString().substring(0, 8);
        if (details != null && "true".equalsIgnoreCase(String.valueOf(details.get("simulateFailure")))) {
            return new GatewayResult(PaymentStatus.FAILED, ref);
        }
        return new GatewayResult(PaymentStatus.SUCCESS, ref);
    }
}
