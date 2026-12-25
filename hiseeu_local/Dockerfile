ARG BUILD_FROM
FROM ${BUILD_FROM}
ARG BUILD_ARCH
ARG MEDIAMTX_VERSION=v1.22.1
RUN apt-get update \
 && apt-get install -y --no-install-recommends nodejs curl ca-certificates tar \
 && rm -rf /var/lib/apt/lists/*
# Feste Version mit Pruefsumme, damit jeder Build dasselbe Programm enthaelt
RUN set -eu; \
    case "${BUILD_ARCH}" in \
      aarch64) M=arm64; SHA=8e87db9faa4f875a1edbae708cfc817ded30ea24a0a249a7f30ae46015d53bf7 ;; \
      *) M=amd64; SHA=654fefeaefacec7af6b439ab918cddef24189111a50a6df23ee29aa0c0c31d13 ;; \
    esac; \
    curl -fsSL -o /tmp/m.tar.gz "https://github.com/bluenviron/mediamtx/releases/download/${MEDIAMTX_VERSION}/mediamtx_${MEDIAMTX_VERSION}_linux_${M}.tar.gz"; \
    echo "${SHA}  /tmp/m.tar.gz" | sha256sum -c -; \
    tar -xzf /tmp/m.tar.gz -C /usr/local/bin mediamtx; \
    rm -f /tmp/m.tar.gz; \
    chmod +x /usr/local/bin/mediamtx
COPY kp2p.js rtsp.js clock.js brake.js settings.js config.js stream.js diagnose.js mqtt.js entities.js status.js /app/
COPY run.sh /run.sh
RUN chmod a+x /run.sh
CMD [ "/run.sh" ]
