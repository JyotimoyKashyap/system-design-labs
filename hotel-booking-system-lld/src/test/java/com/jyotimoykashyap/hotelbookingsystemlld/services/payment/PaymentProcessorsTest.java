package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.PaymentStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.services.payment.PaymentProcessor.PaymentResult;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaymentProcessorsTest {

    private final PaymentGateway gateway = new MockPaymentGateway();

    @Test
    void cardProcessorValidatesCardTokenAndChargesGateway() {
        CardPaymentProcessor processor = new CardPaymentProcessor(gateway);

        PaymentResult result = processor.process(new BigDecimal("16500.00"), Map.of("cardToken", "tok_visa_4242"));
        assertThat(result.status()).isEqualTo(PaymentStatus.SUCCESS);
        assertThat(result.gatewayReference()).startsWith("mock_txn_");

        assertThatThrownBy(() -> processor.process(new BigDecimal("16500.00"), Map.of()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("cardToken");
    }

    @Test
    void upiProcessorValidatesUpiIdFormat() {
        UpiPaymentProcessor processor = new UpiPaymentProcessor(gateway);

        PaymentResult result = processor.process(new BigDecimal("16500.00"), Map.of("upiId", "aarav@okaxis"));
        assertThat(result.status()).isEqualTo(PaymentStatus.SUCCESS);

        assertThatThrownBy(() -> processor.process(new BigDecimal("16500.00"), Map.of("upiId", "invalid-upi")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("upiId");
    }

    @Test
    void walletProcessorValidatesProviderAndAccountIdAndSupportsSimulatedFailure() {
        WalletPaymentProcessor processor = new WalletPaymentProcessor(gateway);

        PaymentResult failed = processor.process(
                new BigDecimal("16500.00"),
                Map.of("walletProvider", "PAYTM", "walletAccountId", "w_123", "simulateFailure", true)
        );
        assertThat(failed.status()).isEqualTo(PaymentStatus.FAILED);

        assertThatThrownBy(() -> processor.process(
                new BigDecimal("16500.00"),
                Map.of("walletProvider", "PAYTM")
        ))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("walletAccountId");
    }

    @Test
    void sanitizeDetailsMasksValuesAndDropsExtraKeys() {
        CardPaymentProcessor card = new CardPaymentProcessor(gateway);
        UpiPaymentProcessor upi = new UpiPaymentProcessor(gateway);
        WalletPaymentProcessor wallet = new WalletPaymentProcessor(gateway);

        assertThat(card.sanitizeDetails(Map.of(
                "cardToken", "tok_visa_4242",
                "cvv", "999",
                "rawPan", "4111111111111111"
        ))).containsExactlyEntriesOf(Map.of("cardToken", "****4242"));

        assertThat(upi.sanitizeDetails(Map.of(
                "upiId", "aarav@okaxis",
                "extraNote", "secret"
        ))).containsExactlyEntriesOf(Map.of("upiId", "aa***@okaxis"));

        assertThat(wallet.sanitizeDetails(Map.of(
                "walletProvider", "PAYTM",
                "walletAccountId", "w_987654",
                "pin", "1234"
        ))).containsExactlyInAnyOrderEntriesOf(Map.of(
                "walletProvider", "PAYTM",
                "walletAccountId", "****7654"
        ));

        // Short suffixes (<= 4 chars), short UPI local parts, and boundary invalid formats
        assertThat(card.sanitizeDetails(Map.of("cardToken", "abcd"))).containsEntry("cardToken", "****");
        assertThat(card.sanitizeDetails(Map.of("cardToken", "abcde"))).containsEntry("cardToken", "****bcde");
        assertThat(upi.sanitizeDetails(Map.of("upiId", "a@okaxis"))).containsEntry("upiId", "a***@okaxis");
        assertThat(upi.sanitizeDetails(Map.of("upiId", "ab@okaxis"))).containsEntry("upiId", "a***@okaxis");
        assertThat(upi.sanitizeDetails(Map.of("upiId", "abc@okaxis"))).containsEntry("upiId", "ab***@okaxis");

        assertThatThrownBy(() -> card.sanitizeDetails(null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("required");
        assertThatThrownBy(() -> card.sanitizeDetails(Map.of("cardToken", "   ")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> upi.validate(Map.of("upiId", "@okaxis")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> upi.validate(Map.of("upiId", "aarav@")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> upi.sanitizeDetails(Map.of("upiId", "bad-upi")))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
