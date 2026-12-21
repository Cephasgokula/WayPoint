package com.waypoint;

import java.util.List;
import java.util.Map;

import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DefaultOAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.server.resource.introspection.BadOpaqueTokenException;
import org.springframework.security.oauth2.server.resource.introspection.OpaqueTokenIntrospector;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
@SecurityScheme(name = "session", type = SecuritySchemeType.HTTP, scheme = "bearer")
class ApiSecurity {
    @Bean
    SecurityFilterChain api(HttpSecurity http, JdbcClient db) throws Exception {
        // Only the server-side gateway forwards an opaque bearer token. Cookies never authenticate here.
        OpaqueTokenIntrospector sessions = token -> {
            return db.sql("""
                SELECT u.id, coalesce(a.role, 'customer') AS role
                FROM session s JOIN "user" u ON u.id = s."userId" LEFT JOIN staff a ON a.actor=u.id
                WHERE s.token = ? AND s."expiresAt" > now() AND u."emailVerified"
                """).param(token).query((rs, _) -> {
                    String id = rs.getString("id");
                    return new DefaultOAuth2AuthenticatedPrincipal(id, Map.of("sub", id),
                        List.of(new SimpleGrantedAuthority(rs.getString("role"))));
                }).optional()
                .orElseThrow(() -> new BadOpaqueTokenException("Invalid session"));
        };
        return http.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .csrf(c -> c.disable())
            .authorizeHttpRequests(a -> a
                .requestMatchers("/actuator/health", "/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                .requestMatchers("/api/support/queue").hasAnyAuthority("agent", "admin")
                .requestMatchers("/api/travel", "/api/travel/**", "/api/support/chats/**").authenticated()
                .anyRequest().denyAll())
            .oauth2ResourceServer(o -> o.opaqueToken(t -> t.introspector(sessions)))
            .build();
    }
}
