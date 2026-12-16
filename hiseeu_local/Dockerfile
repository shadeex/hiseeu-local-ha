ARG BUILD_FROM
FROM ${BUILD_FROM}
ARG BUILD_ARCH
RUN apt-get update \
 && apt-get install -y --no-install-recommends nodejs ffmpeg curl ca-certificates tar \
 && rm -rf /var/lib/apt/lists/*
RUN set -eu; \
    case "${BUILD_ARCH}" in \
      amd64) M=amd64 ;; \
      aarch64) M=arm64 ;; \
      armv7) M=armv7 ;; \
      *) M=amd64 ;; \
    esac; \
    TAG="$(curl -sL https://api.github.com/repos/bluenviron/mediamtx/releases/latest | grep '"tag_name"' | head -1 | cut -d'"' -f4)"; \
    echo "mediamtx ${TAG} linux_${M}"; \
    curl -fsSL -o /tmp/m.tar.gz "https://github.com/bluenviron/mediamtx/releases/download/${TAG}/mediamtx_${TAG}_linux_${M}.tar.gz"; \
    tar -xzf /tmp/m.tar.gz -C /usr/local/bin mediamtx; \
    rm -f /tmp/m.tar.gz; \
    chmod +x /usr/local/bin/mediamtx
COPY kp2p.js /app/kp2p.js
COPY run.sh /run.sh
RUN chmod a+x /run.sh
CMD [ "/run.sh" ]
