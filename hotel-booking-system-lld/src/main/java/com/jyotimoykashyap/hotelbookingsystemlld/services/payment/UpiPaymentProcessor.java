package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class UpiPaymentProcessor extends AbstractPaymentProcessor {

    public UpiPaymentProcessor(PaymentGateway paymentGateway) {
        super(paymentGateway);
    }

    @Override
    public String methodName() {
        return "UPI";
    }

    @Override
    protected void validateDetails(Map<String, Object> details) {
        String upiId = requireDetail(details, "upiId");
        int atIndex = upiId.indexOf('@');
        if (atIndex <= 0 || atIndex == upiId.length() - 1) {
            throw new IllegalArgumentException("Invalid upiId format");
        }
    }

    @Override
    protected Map<String, Object> extractSafeDetails(Map<String, Object> details) {
        String upiId = requireDetail(details, "upiId");
        int atIndex = upiId.indexOf('@');
        String localPart = upiId.substring(0, atIndex);
        String visiblePrefix = localPart.length() <= 2 ? localPart.substring(0, 1) : localPart.substring(0, 2);
        return Map.of("upiId", visiblePrefix + "***" + upiId.substring(atIndex));
    }
}
