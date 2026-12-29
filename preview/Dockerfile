FROM golang:1.26 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN --mount=type=cache,target=/root/.cache/go-build NOTRAY=1 bash build.sh

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates dbus gnome-keyring \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /src/operatorlm /usr/local/bin/operatorlm
COPY preview/entrypoint.sh /entrypoint.sh
ENV HOME=/data
ENTRYPOINT ["/entrypoint.sh"]
