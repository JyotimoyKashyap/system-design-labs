package com.jyotimoykashyap.hotelbookingsystemlld.controllers;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.services.SearchService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/search")
public class SearchController {

    private static final Set<String> KNOWN_PARAMS = Set.of(
            "q", "from", "to", "guests", "minPrice", "maxPrice", "starRating", "amenities"
    );

    private final SearchService searchService;

    public SearchController(SearchService searchService) {
        this.searchService = searchService;
    }

    @GetMapping
    public ResponseEntity<SearchResponse> searchProperties(
            @RequestParam @NotBlank(message = "q is required") String q,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam @Min(value = 1, message = "guests must be at least 1") int guests,
            @RequestParam(required = false) BigDecimal minPrice,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) @Min(1) @Max(5) Integer starRating,
            @RequestParam(required = false) List<String> amenities,
            @RequestParam(required = false) Map<String, String> allParams
    ) {
        Map<String, String> extraFilters = allParams == null ? Map.of() : allParams.entrySet().stream()
                .filter(entry -> !KNOWN_PARAMS.contains(entry.getKey()))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));

        SearchCriteria criteria = new SearchCriteria(
                q, from, to, guests, minPrice, maxPrice, starRating, amenities, extraFilters
        );
        return ResponseEntity.ok(searchService.search(criteria));
    }
}
