package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record SearchCriteria(
        String query,
        LocalDate from,
        LocalDate to,
        int guests,
        BigDecimal minPrice,
        BigDecimal maxPrice,
        Integer starRating,
        List<String> amenities,
        Map<String, String> extraFilters
) {
}
