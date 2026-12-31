package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateUserRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.CreateUserResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.User;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private UserService userService;

    @Test
    void createUserNormalizesInputAndPersists() {
        CreateUserRequest request = new CreateUserRequest("  Aarav Sharma ", " Aarav@Example.COM ", " +91-9988776655 ");
        when(userRepository.existsByEmailIgnoreCase("aarav@example.com")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User user = invocation.getArgument(0);
            ReflectionTestUtils.setField(user, "id", "usr_01");
            return user;
        });

        CreateUserResponse response = userService.createUser(request);

        assertThat(response.userId()).isEqualTo("usr_01");
        assertThat(response.name()).isEqualTo("Aarav Sharma");
        assertThat(response.email()).isEqualTo("aarav@example.com");

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertThat(captor.getValue().getPhone()).isEqualTo("+91-9988776655");
    }

    @Test
    void createUserThrowsConflictWhenEmailAlreadyExists() {
        CreateUserRequest request = new CreateUserRequest("Aarav", "aarav@example.com", "+91-9988776655");
        when(userRepository.existsByEmailIgnoreCase("aarav@example.com")).thenReturn(true);

        assertThatThrownBy(() -> userService.createUser(request))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("aarav@example.com");

        verify(userRepository, never()).save(any());
    }
}
