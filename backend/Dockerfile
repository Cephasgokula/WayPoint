FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /build
COPY pom.xml .
COPY src src
RUN mvn -B -ntp verify

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
COPY --from=build /build/target/waypoint-api-*.jar api.jar
USER 10001
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=10s --start-period=35s --timeout=4s CMD wget -qO- "http://127.0.0.1:${PORT}/actuator/health" || exit 1
ENTRYPOINT ["java","-XX:MaxRAMPercentage=40","-jar","api.jar"]
