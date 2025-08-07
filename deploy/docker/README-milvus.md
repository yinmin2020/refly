# Refly with Milvus Vector Database

This guide explains how to deploy Refly with Milvus as the vector database backend using Docker Compose.

## Overview

Milvus is a cloud-native vector database that provides high-performance vector similarity search. It's ideal for enterprise-grade AI applications that require:

- High-performance vector search
- Horizontal scalability
- ACID transactions
- Multiple index types (IVF, HNSW, etc.)
- Enterprise-grade reliability

## Quick Start

### 1. Prepare Configuration

```bash
cd deploy/docker
cp ../../apps/api/.env.example .env
```

### 2. Configure Milvus Backend

Edit the `.env` file and set:

```bash
# Vector Store Configuration
VECTOR_STORE_BACKEND=milvus

# Milvus Configuration
MILVUS_URI=http://milvus:19530
MILVUS_USERNAME=root
MILVUS_PASSWORD=Milvus
MILVUS_DATABASE=default
MILVUS_COLLECTION_NAME=refly_vectors
```

### 3. Start Services

#### Option A: Using the main compose file (recommended)

1. Uncomment Milvus services in `docker-compose.middleware.yml`:
   - Uncomment the `milvus` service section
   - Uncomment the `etcd` service section
   - Uncomment the volume definitions for `milvus_data` and `etcd_data`

2. Uncomment Milvus environment variables in `docker-compose.yml`

3. Start all services:
   ```bash
   docker compose up -d
   ```

#### Option B: Using separate Milvus compose file

1. Start core services:
   ```bash
   docker compose up -d
   ```

2. Start Milvus services:
   ```bash
   docker compose -f docker-compose.milvus.yml up -d
   ```

### 4. Verify Deployment

1. Check if all services are running:
   ```bash
   docker compose ps
   ```

2. Check Milvus health:
   ```bash
   curl http://localhost:9091/healthz
   ```

3. Access Refly at `http://localhost:5700`

## Configuration Options

### Environment Variables

| Variable | Description | Default |
|----------|-------------|----------|
| `MILVUS_URI` | Milvus server address | `http://localhost:19530` |
| `MILVUS_USERNAME` | Username for authentication | (optional) |
| `MILVUS_PASSWORD` | Password for authentication | (optional) |
| `MILVUS_TOKEN` | Token for Zilliz Cloud | (optional) |
| `MILVUS_DATABASE` | Database name | `default` |
| `MILVUS_COLLECTION_NAME` | Collection name for vectors | `refly_vectors` |

### Using External Milvus Service

To connect to an external Milvus instance (e.g., Zilliz Cloud):

1. Update `.env` file:
   ```bash
   MILVUS_URI=https://your-cluster.zillizcloud.com:443
   MILVUS_TOKEN=your-api-token
   MILVUS_DATABASE=default
   MILVUS_COLLECTION_NAME=refly_vectors
   ```

2. Remove or comment out the local Milvus services in docker-compose files

3. Start only the core services:
   ```bash
   docker compose up -d api web db redis minio searxng
   ```

## Performance Tuning

### Resource Requirements

- **Minimum**: 4GB RAM, 2 CPU cores
- **Recommended**: 8GB RAM, 4 CPU cores
- **Production**: 16GB+ RAM, 8+ CPU cores

### Milvus Configuration

For production deployments, consider:

1. **Index Configuration**: Choose appropriate index types (IVF_FLAT, IVF_SQ8, HNSW)
2. **Memory Management**: Configure segment size and buffer size
3. **Persistence**: Use persistent volumes for data storage
4. **Clustering**: Deploy Milvus in cluster mode for high availability

## Troubleshooting

### Common Issues

1. **Milvus fails to start**:
   - Check if etcd is healthy: `docker logs refly_etcd`
   - Verify MinIO connectivity: `docker logs refly_milvus`
   - Ensure sufficient disk space and memory

2. **Connection errors**:
   - Verify `MILVUS_URI` is correct
   - Check network connectivity between services
   - Validate authentication credentials

3. **Performance issues**:
   - Monitor resource usage: `docker stats`
   - Check Milvus logs for warnings
   - Consider index optimization

### Logs

```bash
# View Milvus logs
docker logs refly_milvus

# View etcd logs
docker logs refly_etcd

# View API logs
docker logs refly_api
```

## Migration

### From Qdrant to Milvus

1. Export data from Qdrant (if needed)
2. Update configuration to use Milvus
3. Restart services
4. Re-index your documents

### From LanceDB to Milvus

1. Update configuration to use Milvus
2. Restart services
3. Re-index your documents

## Monitoring

### Health Checks

- Milvus: `http://localhost:9091/healthz`
- API: `http://localhost:5800`
- Web: `http://localhost:5700`

### Metrics

Milvus provides built-in metrics that can be scraped by Prometheus:
- Endpoint: `http://localhost:9091/metrics`

## Security

### Authentication

For production deployments:

1. Enable Milvus authentication
2. Use strong passwords
3. Configure TLS/SSL
4. Restrict network access

### Network Security

```yaml
# Example: Restrict Milvus access
milvus:
  ports:
    - "127.0.0.1:19530:19530"  # Only localhost access
```

## Support

For issues related to:
- **Refly**: Check the main project documentation
- **Milvus**: Visit [Milvus documentation](https://milvus.io/docs)
- **Docker**: Check Docker and Docker Compose documentation