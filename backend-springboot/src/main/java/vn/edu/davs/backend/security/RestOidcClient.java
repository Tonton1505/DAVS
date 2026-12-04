package vn.edu.davs.backend.security;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import vn.edu.davs.backend.config.SecurityProperties.OidcProperties;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.exception.DavsException;

/**
 * Spring {@link RestClient}-based OIDC Authorization Code + PKCE client with JWKS signature verification.
 */
@Component
@RequiredArgsConstructor
public class RestOidcClient implements OidcClient {

    private static final TypeReference<Map<String, Object>> JACKSON_MAP_TYPE = new TypeReference<>() { };
    private static final ParameterizedTypeReference<Map<String, Object>> SPRING_MAP_TYPE =
            new ParameterizedTypeReference<>() { };

    private final ObjectMapper objectMapper;
    private final RestClient restClient = RestClient.create();

    @Override
    public OidcUserIdentity exchangeCode(
            OidcProperties oidc,
            String code,
            String codeVerifier,
            String redirectUri
    ) {
        try {
            MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
            form.add("grant_type", "authorization_code");
            form.add("code", code);
            form.add("redirect_uri", redirectUri);
            form.add("client_id", oidc.getClientId());
            if (oidc.getClientSecret() != null && !oidc.getClientSecret().isBlank()) {
                form.add("client_secret", oidc.getClientSecret());
            }
            form.add("code_verifier", codeVerifier);

            Map<String, Object> tokenResponse = restClient.post()
                    .uri(oidc.getTokenUri())
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(SPRING_MAP_TYPE);

            if (tokenResponse == null) {
                throw new DavsException(ErrorCode.ERR_AUTH_01);
            }

            if (oidc.getUserinfoUri() != null && !oidc.getUserinfoUri().isBlank()) {
                Object accessTokenObj = tokenResponse.get("access_token");
                if (accessTokenObj != null) {
                    Map<String, Object> userInfo = restClient.get()
                            .uri(oidc.getUserinfoUri())
                            .header("Authorization", "Bearer " + accessTokenObj)
                            .retrieve()
                            .body(SPRING_MAP_TYPE);
                    if (userInfo != null && userInfo.get("email") != null) {
                        return extractIdentity(userInfo);
                    }
                }
            }

            Object idTokenObj = tokenResponse.get("id_token");
            if (idTokenObj instanceof String idToken) {
                Map<String, Object> claims = verifyAndParseIdToken(idToken, oidc);
                return extractIdentity(claims);
            }
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        } catch (DavsException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new DavsException(ErrorCode.ERR_AUTH_01, ex);
        }
    }

    private OidcUserIdentity extractIdentity(Map<String, Object> claims) {
        String subject = claims.get("sub") != null ? String.valueOf(claims.get("sub")) : "";
        String email = claims.get("email") != null ? String.valueOf(claims.get("email")).trim() : "";
        Object verifiedObj = claims.get("email_verified");
        boolean emailVerified = verifiedObj != null && Boolean.parseBoolean(String.valueOf(verifiedObj));
        if (email.isBlank()) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }
        return new OidcUserIdentity(subject, email, emailVerified);
    }

    private Map<String, Object> verifyAndParseIdToken(String jwt, OidcProperties oidc) throws Exception {
        if (oidc.getJwksUri() == null || oidc.getJwksUri().isBlank()) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }
        String[] parts = jwt.split("\\.");
        if (parts.length != 3) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }

        Map<String, Object> header = objectMapper.readValue(
                new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8),
                JACKSON_MAP_TYPE
        );
        String alg = header.get("alg") != null ? String.valueOf(header.get("alg")) : "";
        if (!"RS256".equalsIgnoreCase(alg)) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }
        String kid = header.get("kid") != null ? String.valueOf(header.get("kid")) : null;

        PublicKey key = resolveRsaKeyFromJwks(oidc.getJwksUri(), kid);
        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(key);
        verifier.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        byte[] sigBytes = Base64.getUrlDecoder().decode(parts[2]);
        if (!verifier.verify(sigBytes)) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }

        Map<String, Object> claims = objectMapper.readValue(
                new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8),
                JACKSON_MAP_TYPE
        );
        validateIdTokenClaims(claims, oidc);
        return claims;
    }

    private PublicKey resolveRsaKeyFromJwks(String jwksUri, String kid) throws Exception {
        Map<String, Object> jwks = restClient.get()
                .uri(jwksUri)
                .retrieve()
                .body(SPRING_MAP_TYPE);
        if (jwks == null || !(jwks.get("keys") instanceof List<?> rawKeys)) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }
        for (Object item : rawKeys) {
            if (!(item instanceof Map<?, ?> jwk)) {
                continue;
            }
            if (!"RSA".equalsIgnoreCase(String.valueOf(jwk.get("kty")))) {
                continue;
            }
            Object jwkKid = jwk.get("kid");
            if (kid != null && !kid.equals(jwkKid)) {
                continue;
            }
            Object nObj = jwk.get("n");
            Object eObj = jwk.get("e");
            if (nObj instanceof String n && eObj instanceof String e) {
                BigInteger modulus = new BigInteger(1, Base64.getUrlDecoder().decode(n));
                BigInteger exponent = new BigInteger(1, Base64.getUrlDecoder().decode(e));
                return KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(modulus, exponent));
            }
        }
        throw new DavsException(ErrorCode.ERR_AUTH_01);
    }

    private static void validateIdTokenClaims(Map<String, Object> claims, OidcProperties oidc) {
        Object expObj = claims.get("exp");
        if (!(expObj instanceof Number expNum) || Instant.ofEpochSecond(expNum.longValue()).isBefore(Instant.now())) {
            throw new DavsException(ErrorCode.ERR_AUTH_01);
        }
        String clientId = oidc.getClientId();
        if (clientId != null && !clientId.isBlank()) {
            Object audObj = claims.get("aud");
            boolean audMatch = false;
            if (audObj instanceof String audStr) {
                audMatch = clientId.equals(audStr);
            } else if (audObj instanceof Collection<?> audList) {
                audMatch = audList.stream().anyMatch(v -> clientId.equals(String.valueOf(v)));
            }
            if (!audMatch) {
                throw new DavsException(ErrorCode.ERR_AUTH_01);
            }
        }
        if (oidc.getIssuerUri() != null && !oidc.getIssuerUri().isBlank()) {
            String iss = claims.get("iss") != null ? String.valueOf(claims.get("iss")) : "";
            if (!oidc.getIssuerUri().trim().equals(iss)) {
                throw new DavsException(ErrorCode.ERR_AUTH_01);
            }
        }
    }
}
