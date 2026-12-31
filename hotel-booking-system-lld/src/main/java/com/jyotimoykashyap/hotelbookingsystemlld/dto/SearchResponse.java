package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.util.List;

public record SearchResponse(
        SearchQueryDto query,
        int totalResults,
        List<PropertySummaryDto> properties
) {
}
