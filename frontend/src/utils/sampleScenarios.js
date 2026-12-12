export const SAMPLE_SCENARIOS = [
  {
    id: 'db-pool',
    shortTitle: 'Scenario 1: DB Pool Exhaustion',
    label: 'Payment API DB Pool Exhaustion',
    serviceName: 'payment-api',
    logs: `2026-12-02T10:38:01.102Z INFO [payment-api] Health check passed in 4ms request_id=req_1001
2026-12-02T10:38:15.220Z INFO [payment-api] Processed charge tx_44101 in 42ms user_id=8812
2026-12-02T10:39:18.300Z WARN [payment-api] DB connection pool utilization at 85% active=17 max=20
2026-12-02T10:39:32.512Z WARN [payment-api] DB connection pool utilization at 95% active=19 max=20
2026-12-02T10:39:45.004Z ERROR [payment-api] Failed to acquire DB connection for order_id=90101 after 30000ms
Traceback (most recent call last):
  File "/app/db/pool.py", line 88, in get_connection
    conn = self._pool.connect(timeout=30)
  File "/app/vendor/sqlalchemy/pool/impl.py", line 142, in _do_get
    raise TimeoutError("QueuePool limit of size 20 overflow 10 reached, connection timed out, timeout 30.00")
sqlalchemy.exc.TimeoutError: QueuePool limit of size 20 overflow 10 reached, connection timed out, timeout 30.00
2026-12-02T10:39:46.115Z ERROR [payment-api] Failed to acquire DB connection for order_id=90102 after 30001ms
2026-12-02T10:39:47.204Z ERROR [payment-api] Failed to acquire DB connection for order_id=90103 after 30002ms
2026-12-02T10:39:48.890Z ERROR [payment-api] Failed to acquire DB connection for order_id=90104 after 30000ms
2026-12-02T10:39:50.102Z ERROR [payment-api] Payment settlement aborted for tx_44110: DB pool exhausted
2026/12/02 10:39:56 [error] 1234#1234: *5678 upstream timed out (110: Connection timed out) while reading response header from upstream, client: 10.0.0.12, server: api.payments.internal, request: "POST /api/v1/payments/charge HTTP/1.1", upstream: "http://10.0.1.5:8000/api/v1/payments/charge"
10.0.0.12 - - [02/Dec/2026:10:40:00 +0000] "POST /api/v1/payments/charge HTTP/1.1" 504 182 "-" "CheckoutClient/4.2"
2026-12-02T10:40:05.333Z CRITICAL [payment-api] Database connection pool completely exhausted; dropping incoming checkout requests
2026-12-02T10:40:25.442Z ERROR [payment-api] Failed to acquire DB connection for order_id=90109 after 30003ms
2026-12-02T10:40:30.880Z CRITICAL [payment-api] Database connection pool completely exhausted; dropping incoming checkout requests`,
  },
  {
    id: 'deploy-regression',
    shortTitle: 'Scenario 2: Deploy Regression',
    label: 'Orders Service Post-Deploy Regression',
    serviceName: 'orders-service',
    logs: `2026-12-03T14:10:02.100Z INFO [orders-service] Request GET /api/v2/orders/health 200 OK duration=6ms
2026-12-03T14:11:10.450Z INFO [orders-service] Created order order_id=55001 duration=38ms
2026-12-03T14:14:55.000Z INFO [deploy-controller] Deploying release v2.14.0 (commit 8f3a21d) to orders-service
2026-12-03T14:15:04.221Z INFO [orders-service] Worker started version=v2.14.0 pid=4812
2026-12-03T14:15:11.304Z ERROR [orders-service] Unhandled exception in create_order for order_id=55003
Traceback (most recent call last):
  File "/app/orders/tax_calculator.py", line 54, in compute_tax
    rate = payload["tax_region_code"]
KeyError: 'tax_region_code'
2026-12-03T14:15:12.412Z ERROR [orders-service] Unhandled exception in create_order for order_id=55004
2026-12-03T14:15:14.118Z ERROR [orders-service] Unhandled exception in create_order for order_id=55005
10.0.2.15 - - [03/Dec/2026:14:15:18 +0000] "POST /api/v2/orders HTTP/1.1" 500 94 "-" "WebApp/3.1"
10.0.2.21 - - [03/Dec/2026:14:15:19 +0000] "POST /api/v2/orders HTTP/1.1" 500 94 "-" "WebApp/3.1"
2026-12-03T14:15:24.889Z WARN [orders-service] Error rate exceeded 5% SLA threshold (current: 42.3%)
2026-12-03T14:15:27.015Z ERROR [orders-service] SchemaValidationError: missing field 'tax_region_code' in v2.14.0 payload for order_id=55007
2026-12-03T14:15:42.333Z CRITICAL [orders-service] Checkout pipeline failing after release v2.14.0 rollout; 500 error spike detected`,
  },
  {
    id: 'network-failure',
    shortTitle: 'Scenario 3: Network Connectivity',
    label: 'API Gateway Downstream Network Failure',
    serviceName: 'api-gateway',
    logs: `2026-12-04T08:01:10.012Z INFO [api-gateway] Upstream cluster fraud-check-svc healthy endpoints=3
2026-12-04T08:03:11.119Z WARN [api-gateway] Slow DNS lookup for fraud-check.internal took 420ms
2026-12-04T08:04:01.005Z ERROR [api-gateway] Outbound request failed: connect ETIMEDOUT 10.24.8.19:8443 request_id=req_801
2026-12-04T08:04:02.118Z ERROR [api-gateway] Outbound request failed: connect ETIMEDOUT 10.24.8.19:8443 request_id=req_802
2026-12-04T08:04:04.512Z ERROR [api-gateway] Outbound request failed: connect EHOSTUNREACH 10.24.8.20:8443 request_id=req_803
2026-12-04T08:04:06.900Z ERROR [api-gateway] DNS resolution failed: getaddrinfo ENOTFOUND fraud-check.internal
2026-12-04T08:04:09.110Z ERROR [api-gateway] Outbound request failed: connect ECONNREFUSED 10.24.8.19:8443 request_id=req_804
2026/12/04 08:04:11 [error] 882#882: *9001 connect() failed (111: Connection refused) while connecting to upstream, client: 192.168.10.5, server: gateway.prod, request: "POST /api/v1/verify HTTP/1.1", upstream: "http://10.24.8.19:8443/verify"
192.168.10.5 - - [04/Dec/2026:08:04:14 +0000] "POST /api/v1/verify HTTP/1.1" 502 157 "-" "MobileApp/9.0"
192.168.10.12 - - [04/Dec/2026:08:04:17 +0000] "POST /api/v1/verify HTTP/1.1" 504 182 "-" "MobileApp/9.0"
2026-12-04T08:04:20.410Z WARN [api-gateway] Circuit breaker OPEN for downstream fraud-check.internal failures=12
2026-12-04T08:04:35.901Z CRITICAL [api-gateway] Downstream network connectivity lost to fraud-check.internal; failing requests open with 502/504`,
  },
];
