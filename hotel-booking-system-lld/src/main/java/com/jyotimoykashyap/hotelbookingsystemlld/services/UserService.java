package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateUserRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateUserResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.User;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
public class UserService {

    private final UserRepository userRepository;

    public UserService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * Registers a new user with a normalized lowercase email, rejecting duplicates with 409 Conflict.
     */
    @Transactional
    public CreateUserResponse createUser(CreateUserRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ConflictException("User with email '" + normalizedEmail + "' already exists");
        }

        User user = new User(
                request.name().trim(),
                normalizedEmail,
                request.phone().trim()
        );
        try {
            User saved = userRepository.save(user);
            return new CreateUserResponse(saved.getId(), saved.getName(), saved.getEmail());
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("User with email '" + normalizedEmail + "' already exists");
        }
    }
}
