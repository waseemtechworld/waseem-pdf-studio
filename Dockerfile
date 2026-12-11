FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gunicorn==23.0.0
COPY website.py .
COPY site ./site
COPY server/editor.py ./server/editor.py
RUN useradd --system --uid 10001 appuser
USER appuser
ENV WASEEM_HOSTED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 10000
CMD ["gunicorn","--bind","0.0.0.0:10000","--workers","1","--timeout","45","--max-requests","150","--max-requests-jitter","20","website:application"]
