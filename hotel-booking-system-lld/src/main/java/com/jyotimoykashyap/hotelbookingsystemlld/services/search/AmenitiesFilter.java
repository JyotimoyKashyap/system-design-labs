package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class AmenitiesFilter implements PropertyFilter {

    @Override
    public boolean matches(Property property, SearchCriteria criteria) {
        if (criteria.amenities() == null || criteria.amenities().isEmpty()) {
            return true;
        }
        Set<String> required = criteria.amenities().stream()
                .filter(Objects::nonNull)
                .map(a -> a.trim().toUpperCase(Locale.ROOT))
                .filter(a -> !a.isEmpty())
                .collect(Collectors.toSet());
        return required.isEmpty() || property.getAmenities().containsAll(required);
    }
}
