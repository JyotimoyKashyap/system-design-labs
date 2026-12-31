package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class CardPaymentProcessor extends AbstractPaymentProcessor {

    public CardPaymentProcessor(PaymentGateway paymentGateway) {
        super(paymentGateway);
    }

    @Override
    public String methodName() {
        return "CARD";
    }

    @Override
    protected void validateDetails(Map<String, Object> details) {
        requireDetail(details, "cardToken");
    }

    @Override
    protected Map<String, Object> extractSafeDetails(Map<String, Object> details) {
        return Map.of("cardToken", maskSuffix(requireDetail(details, "cardToken")));
    }
}
