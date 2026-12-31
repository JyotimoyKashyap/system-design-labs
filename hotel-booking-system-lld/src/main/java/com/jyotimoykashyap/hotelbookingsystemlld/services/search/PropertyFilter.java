package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;

/**
 * Pluggable property-level search filter evaluated before room-type availability lookup.
 */
public interface PropertyFilter {
    boolean matches(Property property, SearchCriteria criteria);
}
