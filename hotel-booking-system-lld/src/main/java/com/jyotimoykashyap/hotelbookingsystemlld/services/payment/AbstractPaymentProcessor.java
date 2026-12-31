package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentGateway.GatewayResult;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Shared base class handling gateway invocation, detail validation, and safe detail redaction.
 */
public abstract class AbstractPaymentProcessor implements PaymentProcessor {

    private final PaymentGateway paymentGateway;

    protected AbstractPaymentProcessor(PaymentGateway paymentGateway) {
        this.paymentGateway = paymentGateway;
    }

    @Override
    public final void validate(Map<String, Object> details) {
        if (details == null) {
            throw new IllegalArgumentException("Payment details are required for " + methodName());
        }
        validateDetails(details);
    }

    @Override
    public final Map<String, Object> sanitizeDetails(Map<String, Object> details) {
        validate(details);
        return extractSafeDetails(details);
    }

    @Override
    public final PaymentResult process(BigDecimal amount, Map<String, Object> details) {
        validate(details);
        GatewayResult result = paymentGateway.charge(methodName(), amount, details);
        return new PaymentResult(result.status(), result.gatewayReference());
    }

    protected abstract void validateDetails(Map<String, Object> details);

    protected abstract Map<String, Object> extractSafeDetails(Map<String, Object> details);

    protected String requireDetail(Map<String, Object> details, String key) {
        Object value = details.get(key);
        if (!(value instanceof String str) || str.trim().isEmpty()) {
            throw new IllegalArgumentException(
                    "Payment detail '" + key + "' is required for " + methodName()
            );
        }
        return str.trim();
    }

    protected String maskSuffix(String value) {
        if (value.length() <= 4) {
            return "****";
        }
        return "****" + value.substring(value.length() - 4);
    }
}
