# Build từ gốc repo: docker build -t apc-portal-media apps/media
FROM rust:1.100-alpine AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src src
RUN cargo build --release --locked

# Tệp chạy tĩnh (musl) nên image cuối không cần gì khác: không shell, không thư viện hệ thống phải vá.
FROM scratch
COPY --from=build /src/target/release/apc-media /apc-media
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=6 CMD ["/apc-media", "--health"]
ENTRYPOINT ["/apc-media"]
