package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateOwnerRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateOwnerResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.OwnerRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
public class OwnerService {

    private final OwnerRepository ownerRepository;

    public OwnerService(OwnerRepository ownerRepository) {
        this.ownerRepository = ownerRepository;
    }

    /**
     * Onboards a property owner (individual or chain) with a normalized email, rejecting duplicates.
     */
    @Transactional
    public CreateOwnerResponse createOwner(CreateOwnerRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (ownerRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ConflictException("Owner with email '" + normalizedEmail + "' already exists");
        }

        Owner owner = new Owner(
                request.name().trim(),
                normalizedEmail,
                request.phone().trim()
        );
        try {
            Owner saved = ownerRepository.save(owner);
            return new CreateOwnerResponse(saved.getId(), saved.getName());
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Owner with email '" + normalizedEmail + "' already exists");
        }
    }
}
