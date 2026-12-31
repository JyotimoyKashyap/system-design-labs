package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class WalletPaymentProcessor extends AbstractPaymentProcessor {

    public WalletPaymentProcessor(PaymentGateway paymentGateway) {
        super(paymentGateway);
    }

    @Override
    public String methodName() {
        return "WALLET";
    }

    @Override
    protected void validateDetails(Map<String, Object> details) {
        requireDetail(details, "walletProvider");
        requireDetail(details, "walletAccountId");
    }

    @Override
    protected Map<String, Object> extractSafeDetails(Map<String, Object> details) {
        return Map.of(
                "walletProvider", requireDetail(details, "walletProvider"),
                "walletAccountId", maskSuffix(requireDetail(details, "walletAccountId"))
        );
    }
}
