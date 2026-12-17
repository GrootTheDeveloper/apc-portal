# Công cụ sao lưu/khôi phục. pg_dump phải cùng phiên bản chính với postgres trong compose (17).
# Tách khỏi image API để container web không mang công cụ và khóa của kho sao lưu.
FROM alpine:3.22
RUN apk add --no-cache age bash coreutils curl jq postgresql17-client rclone tar
WORKDIR /opt/backup
COPY *.sh ./
RUN chmod +x ./*.sh && adduser -D -u 10001 backup && install -d -o backup /work /status
USER backup
CMD ["./backup.sh"]
