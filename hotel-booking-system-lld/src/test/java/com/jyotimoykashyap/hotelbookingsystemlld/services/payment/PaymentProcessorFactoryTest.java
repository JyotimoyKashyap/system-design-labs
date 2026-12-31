package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaymentProcessorFactoryTest {

    private final PaymentGateway gateway = new MockPaymentGateway();

    @Test
    void getProcessorResolvesRegisteredMethodsCaseInsensitively() {
        PaymentProcessorFactory factory = new PaymentProcessorFactory(List.of(
                new CardPaymentProcessor(gateway),
                new UpiPaymentProcessor(gateway),
                new WalletPaymentProcessor(gateway)
        ));

        assertThat(factory.getProcessor("card")).isInstanceOf(CardPaymentProcessor.class);
        assertThat(factory.getProcessor(" UPI ")).isInstanceOf(UpiPaymentProcessor.class);
        assertThat(factory.getProcessor("Wallet")).isInstanceOf(WalletPaymentProcessor.class);
    }

    @Test
    void getProcessorRejectsUnsupportedOrBlankMethod() {
        PaymentProcessorFactory factory = new PaymentProcessorFactory(List.of(new UpiPaymentProcessor(gateway)));

        assertThatThrownBy(() -> factory.getProcessor("CRYPTO"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Unsupported payment method");

        assertThatThrownBy(() -> factory.getProcessor("  "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("required");
    }

    @Test
    void constructorRejectsDuplicateMethodRegistrations() {
        PaymentProcessor duplicate = new PaymentProcessor() {
            @Override
            public String methodName() {
                return "upi";
            }

            @Override
            public PaymentResult process(BigDecimal amount, Map<String, Object> details) {
                return new PaymentResult(PaymentStatus.SUCCESS, "ref");
            }
        };

        assertThatThrownBy(() -> new PaymentProcessorFactory(List.of(
                new UpiPaymentProcessor(gateway),
                duplicate
        ))).isInstanceOf(IllegalStateException.class);
    }
}
