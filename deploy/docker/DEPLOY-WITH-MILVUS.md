# 使用 Milvus 部署 Refly

本指南说明如何部署 Refly 并使用 Milvus 作为向量数据库，而不启动 Qdrant。

## 快速开始

### 1. 环境配置

首先，复制环境变量模板并配置：

```bash
# 复制环境变量模板
cp ../../apps/api/.env.example ../../apps/api/.env
```

编辑 `apps/api/.env` 文件，确保以下配置：

```bash
# 设置向量数据库后端为 Milvus
VECTOR_STORE_BACKEND=milvus

# Milvus 配置（Docker 部署时使用以下默认值）
MILVUS_URI=http://localhost:19530
MILVUS_USERNAME=
MILVUS_PASSWORD=
MILVUS_TOKEN=
MILVUS_DATABASE=default
MILVUS_COLLECTION_NAME=refly_vectors
```

### 2. 部署方式

#### 方式一：使用 Override 文件（推荐）

这是最简单的方式，使用我们提供的 override 文件：

```bash
# 进入 Docker 部署目录
cd deploy/docker

# 使用 Milvus override 启动所有服务
docker-compose -f docker-compose.yml -f docker-compose.milvus-override.yml up -d
```

#### 方式二：选择性启动服务

如果你想更精确地控制启动的服务：

```bash
# 进入 Docker 部署目录
cd deploy/docker

# 1. 启动基础中间件（排除 qdrant）
docker-compose -f docker-compose.middleware.yml up -d db minio redis

# 2. 启动 Milvus 栈
docker-compose -f docker-compose.milvus.yml up -d

# 3. 启动主服务（需要修改依赖）
docker-compose -f docker-compose.yml -f docker-compose.milvus-override.yml up -d api web
```

#### 方式三：修改 middleware 文件

如果你想直接修改配置文件：

1. 编辑 `docker-compose.middleware.yml`
2. 取消注释 Milvus 相关服务（milvus, etcd）
3. 注释掉 qdrant 服务
4. 取消注释 volumes 中的 `milvus_data` 和 `etcd_data`

```bash
# 启动所有服务
docker-compose up -d
```

### 3. 验证部署

检查服务状态：

```bash
# 查看所有服务状态
docker-compose ps

# 检查 Milvus 健康状态
curl http://localhost:9091/healthz

# 检查 Refly API 状态
curl http://localhost:5800
```

### 4. 访问应用

- **Refly Web 界面**: http://localhost:5700
- **Refly API**: http://localhost:5800
- **Milvus**: http://localhost:19530
- **Milvus Web UI**: http://localhost:9091

## 端口说明

| 服务 | 端口 | 说明 |
|------|------|------|
| Refly Web | 5700 | Web 界面 |
| Refly API | 5800 | API 服务 |
| Milvus | 19530 | Milvus 服务端口 |
| Milvus Web UI | 9091 | Milvus 管理界面 |
| PostgreSQL | 35432 | 数据库 |
| MinIO | 39000 | 对象存储 |
| Redis | 36379 | 缓存 |

## 故障排除

### Milvus 连接失败

1. 检查 Milvus 服务是否正常运行：
   ```bash
   docker logs refly_milvus
   ```

2. 检查 etcd 服务状态：
   ```bash
   docker logs refly_etcd
   ```

3. 验证网络连接：
   ```bash
   docker exec refly_api curl -f http://milvus:19530/healthz
   ```

### API 服务启动失败

1. 检查环境变量配置：
   ```bash
   docker exec refly_api env | grep MILVUS
   ```

2. 查看 API 日志：
   ```bash
   docker logs refly_api
   ```

### 清理和重新部署

```bash
# 停止所有服务
docker-compose -f docker-compose.yml -f docker-compose.milvus-override.yml down

# 清理数据卷（注意：这会删除所有数据）
docker-compose -f docker-compose.yml -f docker-compose.milvus-override.yml down -v

# 重新部署
docker-compose -f docker-compose.yml -f docker-compose.milvus-override.yml up -d
```

## 配置说明

### Milvus 环境变量

- `MILVUS_URI`: Milvus 服务地址
- `MILVUS_USERNAME`: 用户名（可选）
- `MILVUS_PASSWORD`: 密码（可选）
- `MILVUS_TOKEN`: 访问令牌（可选）
- `MILVUS_DATABASE`: 数据库名称（默认：default）
- `MILVUS_COLLECTION_NAME`: 集合名称（默认：refly_vectors）

### 外部 Milvus 服务

如果你想连接到外部的 Milvus 服务（如 Zilliz Cloud），只需：

1. 修改 `apps/api/.env` 中的 `MILVUS_URI` 为外部地址
2. 配置相应的认证信息
3. 只启动 Refly 服务，不启动 Milvus 容器：

```bash
docker-compose -f docker-compose.yml up -d
```

## 性能优化

- 根据数据量调整 Milvus 的内存配置
- 考虑使用 SSD 存储以提高性能
- 监控 Milvus 和 etcd 的资源使用情况

更多详细信息请参考 [README-milvus.md](./README-milvus.md)。