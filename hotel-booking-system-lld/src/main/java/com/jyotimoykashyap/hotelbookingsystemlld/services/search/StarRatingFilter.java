package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import org.springframework.stereotype.Component;

@Component
public class StarRatingFilter implements PropertyFilter {

    @Override
    public boolean matches(Property property, SearchCriteria criteria) {
        if (criteria.starRating() == null) {
            return true;
        }
        return property.getStarRating() >= criteria.starRating();
    }
}
