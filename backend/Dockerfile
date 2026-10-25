FROM python:3.12-slim
WORKDIR /app
COPY server.py ./
ENV TZ=Europe/Berlin
EXPOSE 8080
USER 1000
CMD ["python3", "server.py"]
