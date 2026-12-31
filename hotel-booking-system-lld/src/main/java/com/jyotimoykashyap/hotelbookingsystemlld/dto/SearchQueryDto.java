package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.time.LocalDate;

public record SearchQueryDto(
        String location,
        LocalDate from,
        LocalDate to,
        int guests
) {
}
