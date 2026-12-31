package com.jyotimoykashyap.hotelbookingsystemlld.services.payment;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Indexes all registered {@link PaymentProcessor} beans by normalized method name for O(1) lookup.
 */
@Component
public class PaymentProcessorFactory {

    private final Map<String, PaymentProcessor> processorsByMethod;

    public PaymentProcessorFactory(List<PaymentProcessor> processors) {
        this.processorsByMethod = processors.stream()
                .collect(Collectors.toUnmodifiableMap(
                        processor -> processor.methodName().trim().toUpperCase(Locale.ROOT),
                        Function.identity()
                ));
    }

    public PaymentProcessor getProcessor(String method) {
        if (method == null || method.trim().isEmpty()) {
            throw new IllegalArgumentException("Payment method is required");
        }
        String normalized = method.trim().toUpperCase(Locale.ROOT);
        PaymentProcessor processor = processorsByMethod.get(normalized);
        if (processor == null) {
            throw new IllegalArgumentException("Unsupported payment method: " + method);
        }
        return processor;
    }
}
