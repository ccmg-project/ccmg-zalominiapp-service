# Monitoring

## Dashboards to import

This monitoring stack is prepared for these Grafana dashboards:

- Node Exporter Full: server CPU, memory, disk, filesystem, and network metrics from `node-exporter`.
- NodeJS Application Dashboard: NestJS/application metrics from the app `/metrics` endpoint.
- MongoDB Dashboard: MongoDB metrics from `mongodb-exporter`.

Grafana auto-loads dashboard JSON files from:

```text
monitoring/dashboards
```

To add a dashboard, export/download its JSON and put it in that folder. Grafana checks the folder every 30 seconds via `monitoring/provisioning/dashboards/dashboard.yaml`.

Suggested dashboard sources:

- Node Exporter Full: Grafana dashboard ID `1860`.
- NodeJS Application Dashboard: use the existing `monitoring/dashboards/nodejs-observability.json`, or replace it with your preferred NodeJS dashboard JSON.
- MongoDB Dashboard: use a MongoDB exporter dashboard compatible with Percona `mongodb_exporter`.

## Exporters

Prometheus now scrapes three jobs:

```yaml
nodejs: ${NODEJS_METRICS_TARGET}/metrics
node-exporter: node-exporter:9100/metrics
mongodb: mongodb-exporter:9216/metrics
```

For production, set the app metrics target to the backend container name on the same Docker network:

```env
NODEJS_METRICS_TARGET=ccmg-zalominiapp-service:8001
```

If the backend container has a different service name, use that name instead.

`node-exporter` exposes host/server metrics. If this stack is run on Docker Desktop for Windows or macOS, the metrics may describe the Docker Linux VM more than the physical host. On a Linux server, it is the usual setup for host metrics.

`mongodb-exporter` uses this environment variable:

```env
MONGODB_EXPORTER_URI=mongodb://user:password@host.docker.internal:27017/admin
```

If `MONGODB_EXPORTER_URI` is not set, it falls back to:

```text
mongodb://host.docker.internal:27017/admin
```

For MongoDB Atlas, use the Atlas connection string and include the auth database/options required by your cluster.

## Outbox alerts

The application exposes outbox health gauges on `/metrics`:

```text
outbox_pending_total
outbox_failed_total
outbox_aged_pending_total
```

Prometheus loads alert rules from:

```text
monitoring/alerts/outbox-alerts.yml
```

The current alert rules fire when:

- `outbox_failed_total > 0` for 5 minutes.
- `outbox_aged_pending_total > 0` for 5 minutes.

After changing exporter config, restart monitoring:

```bash
docker compose --env-file .env -f monitoring/docker-compose.monitoring.yml up -d
```

Then check Prometheus targets at:

```text
http://localhost:9090/targets
```

Thư mục này chứa cấu hình monitoring cho service NestJS bằng:

- Grafana: giao diện dashboard.
- Prometheus: thu thập metrics từ endpoint `/metrics`.
- Loki: nhận và lưu log từ Winston logger.

## Chạy monitoring

```bash
docker compose -f monitoring/docker-compose.monitoring.yml up -d
```

Truy cập:

### 💻 1. Môi trường Local (Nếu chạy local):
- Grafana: `http://localhost:3001`
- Prometheus: `http://localhost:9090`
- Loki ready check: `http://localhost:3100/ready`

*Lưu ý: `http://localhost:3100/` trả về `404 page not found` là bình thường, vì Loki không có UI tại root path.*

### 🌐 2. Môi trường VPS (Truy cập bảo mật qua SSH Tunneling):
Do toàn bộ hệ thống giám sát trên VPS chỉ lắng nghe ở địa chỉ nội bộ (`127.0.0.1`) để đảm bảo an toàn bảo mật tối đa, bạn cần mở đường hầm SSH (SSH Tunnel) từ máy local của bạn để truy cập:

*   **Lệnh kết nối Grafana (Xem Logs/Dashboards - Cổng 3001):**
    Chạy lệnh này trên terminal máy local của bạn (giữ nguyên cửa sổ terminal này khi xem):
    ```bash
    ssh -N -L 3001:127.0.0.1:3001 username@ip_vps -p port_ssh
    ```
*   **Lệnh kết nối Prometheus (Kiểm tra Target/Metrics - Cổng 9090):**
    Chạy lệnh này trên một cửa sổ terminal mới ở máy local của bạn:
    ```bash
    ssh -N -L 9090:127.0.0.1:9090 username@ip_vps -p port_ssh
    ```

*(Hãy thay thế `username`, `ip_vps`, và `port_ssh` bằng thông tin đăng nhập VPS thực tế của bạn. Sau khi mở lệnh, truy cập `http://localhost:3001` hoặc `http://localhost:9090` bằng trình duyệt web cá nhân).*

## Cấu hình kết nối

Nếu app chạy trực tiếp trên máy host:

```env
LOKI_HOST=http://localhost:3100
```

Prometheus đang scrape app qua:

```yaml
targets: ['host.docker.internal:8001']
```

Nếu app chạy trong Docker cùng network với monitoring, nên đổi thành:

```env
LOKI_HOST=http://loki:3100
```

Và đổi target Prometheus thành service name của app, ví dụ:

```yaml
targets: ['app:8001']
```

## Kiểm tra Loki có data

Trong Grafana, vào Explore hoặc panel query Loki và thử:

```logql
{app="ccmg-zalominiapp-service"}
```

Nếu panel đang để dạng Time series, dùng metric query:

```logql
sum(count_over_time({app="ccmg-zalominiapp-service"}[1m]))
```

Nếu không có data:

- Gọi một vài API của backend để tạo log mới.
- Kiểm tra time range của Grafana, ví dụ `Last 1 hour` hoặc `Last 24 hours`.
- Kiểm tra `LOKI_HOST` có đúng với cách app đang chạy không.
- Trong Grafana Loki query, dùng Label browser để xem label `app` có tồn tại không.

## Ý nghĩa các chỉ số trong NodeJS Application Dashboard

### CPU

CPU Usage cho biết process NodeJS đang dùng bao nhiêu CPU.

- CPU tăng đột biến ngắn hạn thường là bình thường khi traffic tăng.
- CPU cao liên tục có thể do xử lý nặng, vòng lặp đồng bộ, serialize JSON lớn, crypto, hoặc job chạy trong request path.
- CPU cao kèm Event Loop Lag cao thường là dấu hiệu code đang block event loop.

### Memory

Memory trong NodeJS thường gồm các chỉ số:

- RSS Memory: tổng bộ nhớ process NodeJS đang giữ từ hệ điều hành.
- Heap Used: bộ nhớ JavaScript đang sử dụng.
- Heap Total: tổng heap V8 đã cấp phát.
- External Memory: bộ nhớ ngoài heap, thường liên quan Buffer hoặc native module.

Cách đọc nhanh:

- Heap Used tăng rồi giảm sau GC: bình thường.
- Heap Used tăng đều và không giảm: nghi ngờ memory leak.
- RSS tăng nhưng Heap Used không tăng tương ứng: xem thêm Buffer, file upload, stream, native dependency.

### Event Loop

Event Loop Lag là độ trễ của event loop. Đây là chỉ số rất quan trọng với NodeJS.

- Lag thấp: app phản hồi ổn định.
- Lag cao: request có thể chậm ngay cả khi CPU chưa đạt 100%.
- Nguyên nhân thường gặp: code sync nặng, loop lớn, JSON parse/stringify lớn, callback bị dồn lại, hoặc xử lý quá nhiều trong một request.

### HTTP Requests

Nhóm HTTP cho biết tình trạng traffic và response:

- Request Rate / RPS: số request mỗi giây.
- Response Time / Latency: thời gian xử lý request.
- Status Codes: phân bổ response `2xx`, `4xx`, `5xx`.

Latency percentile:

- p50: 50% request nhanh hơn giá trị này.
- p90: 90% request nhanh hơn giá trị này.
- p95: 95% request nhanh hơn giá trị này.
- p99: nhóm request chậm nhất, hữu ích để phát hiện tail latency.

Cách đọc nhanh:

- RPS tăng và latency tăng: hệ thống đang gặp bottleneck tại app, DB, cache, hoặc API ngoài.
- `5xx` tăng: lỗi server, cần xem log error trong Loki.
- `4xx` tăng: có thể do client sai request, token lỗi, validation lỗi, hoặc route bị gọi sai.

### Garbage Collection

GC cho biết V8 đang dọn bộ nhớ như thế nào:

- GC Count: số lần GC chạy.
- GC Duration: thời gian mỗi lần GC mất để dọn bộ nhớ.

Dấu hiệu cần chú ý:

- GC Duration cao: app có thể bị pause lâu, làm latency tăng.
- GC Count tăng nhanh kèm Heap Used cao: app đang tạo quá nhiều object hoặc có memory pressure.
- GC nhiều kèm throughput giảm: cần xem lại cách tạo object, mapping data, payload response, query result lớn.

### Active Handles và Active Requests

Active Handles là số handle libuv còn mở, ví dụ socket, timer, server connection.

Active Requests là các request/task cấp thấp đang được libuv xử lý.

Nếu các chỉ số này tăng liên tục và không giảm:

- Có thể có socket, timer, stream, file handle, hoặc DB connection bị giữ lại.
- Cần đối chiếu với log, traffic và connection pool.

### Process

Process metrics cho biết trạng thái của process NodeJS:

- Uptime: app đã chạy được bao lâu.
- Process Start Time: thời điểm process bắt đầu.

Nếu uptime reset thường xuyên:

- App có thể bị crash.
- Container có thể bị restart.
- Có thể vừa deploy lại.

### Logs

Nếu dashboard có panel Loki:

- Log rate: số log theo thời gian.
- Error logs: số log level error.
- Request logs: log request vào/ra từ `LoggingInterceptor`.

Cách đọc nhanh:

- Error log tăng cùng lúc `5xx` tăng: ưu tiên xem stack trace.
- Log rate tăng mạnh nhưng RPS không tăng: có thể app đang log quá nhiều hoặc lặp lỗi.
- Không có log: kiểm tra `LOKI_HOST`, app đã restart sau khi đổi env chưa, và query label có đúng không.

## Mẫu chẩn đoán nhanh

| Hiện tượng                     | Hướng kiểm tra                                                             |
| ------------------------------ | -------------------------------------------------------------------------- |
| Dashboard Prometheus `No data` | Kiểm tra Prometheus target `/metrics`, app port `8001`, và network         |
| Loki `No data`                 | Kiểm tra query LogQL, `LOKI_HOST`, time range, và app có tạo log mới không |
| CPU cao                        | Kiểm tra Event Loop Lag, endpoint có latency cao, job sync                 |
| Heap tăng đều                  | Nghi memory leak, xem GC và object/payload lớn                             |
| Latency p95/p99 cao            | Kiểm tra DB/API ngoài, event loop, error log                               |
| `5xx` tăng                     | Xem Loki error logs theo cùng khoảng thời gian                             |
| Uptime reset                   | Kiểm tra container restart, crash log, deploy gần nhất                     |
