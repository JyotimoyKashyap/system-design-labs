package com.jyotimoykashyap.hotelbookingsystemlld.controllers;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.services.PropertyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/owners/{ownerId}/properties")
public class PropertyController {

    private final PropertyService propertyService;

    public PropertyController(PropertyService propertyService) {
        this.propertyService = propertyService;
    }

    @PostMapping
    public ResponseEntity<AddPropertyResponse> addProperty(
            @PathVariable String ownerId,
            @Valid @RequestBody AddPropertyRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(propertyService.addProperty(ownerId, request));
    }
}
