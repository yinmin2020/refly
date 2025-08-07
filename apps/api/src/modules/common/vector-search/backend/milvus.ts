import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MilvusClient, DataType, MetricType } from '@zilliz/milvus2-sdk-node';
import {
  VectorSearchBackend,
  VectorPoint,
  VectorSearchRequest,
  VectorSearchResult,
  VectorFilter,
  VectorScrollRequest,
} from './interface';
import { toMilvusFilter } from './filter-utils';

@Injectable()
export class MilvusVectorSearchBackend implements VectorSearchBackend {
  private readonly logger = new Logger(MilvusVectorSearchBackend.name);
  private readonly INIT_TIMEOUT = 10000; // 10 seconds timeout

  private client: MilvusClient;
  private collectionName: string;
  private collectionExists: boolean = false;

  constructor(private readonly configService: ConfigService) {
    const address = this.configService.get<string>('vectorStore.milvus.address', 'localhost:19530');
    const username = this.configService.get<string>('vectorStore.milvus.username');
    const password = this.configService.get<string>('vectorStore.milvus.password');
    const token = this.configService.get<string>('vectorStore.milvus.token');
    
    this.collectionName = this.configService.get<string>(
      'vectorStore.milvus.collectionName',
      'refly_vectors'
    );

    // Initialize Milvus client
    const clientConfig: any = { address };
    
    if (token) {
      clientConfig.token = token;
    } else if (username && password) {
      clientConfig.username = username;
      clientConfig.password = password;
    }

    this.client = new MilvusClient(clientConfig);
  }

  estimatePointsSize(filter: VectorFilter): number {
    // Milvus doesn't support synchronous count operations
    // Return 0 as a placeholder - this method is used for optimization hints
    return 0;
  }

  async initialize(): Promise<void> {
    const initPromise = this.checkCollectionExists();
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Milvus initialization timed out after ${this.INIT_TIMEOUT}ms`));
      }, this.INIT_TIMEOUT);
    });

    try {
      await Promise.race([initPromise, timeoutPromise]);
      this.logger.log('Milvus collection initialized successfully');
    } catch (error) {
      this.logger.error(`Failed to initialize Milvus collection: ${error}`);
      throw error;
    }
  }

  private async checkCollectionExists(): Promise<void> {
    try {
      const result = await this.client.hasCollection({
        collection_name: this.collectionName,
      });
      this.collectionExists = Boolean(result.value);
    } catch (error) {
      this.logger.error('Error checking collection existence:', error);
      this.collectionExists = false;
    }
  }

  private async ensureCollectionExists(vectorDim: number): Promise<void> {
    if (this.collectionExists) {
      this.logger.debug(`Collection already exists: ${this.collectionName}`);
      return;
    }

    try {
      // Create collection with schema
      const schema = {
        collection_name: this.collectionName,
        description: 'Refly vector collection',
        fields: [
          {
            name: 'id',
            description: 'Primary key',
            data_type: DataType.VarChar,
            max_length: 255,
            is_primary_key: true,
          },
          {
            name: 'vector',
            description: 'Vector field',
            data_type: DataType.FloatVector,
            dim: vectorDim,
          },
          {
            name: 'payload',
            description: 'Metadata payload',
            data_type: DataType.JSON,
          },
        ],
      };

      await this.client.createCollection(schema);
      this.collectionExists = true;
      this.logger.log(`Collection created successfully: ${this.collectionName}`);

      // Create index for vector field
      await this.client.createIndex({
        collection_name: this.collectionName,
        field_name: 'vector',
        index_type: 'IVF_FLAT',
        metric_type: MetricType.COSINE,
        params: { nlist: 1024 },
      });

      // Load collection
      await this.client.loadCollection({
        collection_name: this.collectionName,
      });

      this.logger.log(`Collection indexed and loaded: ${this.collectionName}`);
    } catch (error) {
      this.logger.error('Error creating collection:', error);
      throw error;
    }
  }

  async isCollectionEmpty(): Promise<boolean> {
    try {
      const result = await this.client.hasCollection({
        collection_name: this.collectionName,
      });
      
      if (!result.value) {
        return true;
      }

      const stats = await this.client.getCollectionStatistics({
        collection_name: this.collectionName,
      });

      const rowCount = stats.stats.find(stat => stat.key === 'row_count')?.value || '0';
      return parseInt(String(rowCount)) === 0;
    } catch (error) {
      this.logger.error('Error checking if collection is empty:', error);
      return true;
    }
  }

  async updatePayload(filter: VectorFilter, payload: Record<string, any>): Promise<any> {
    if (!this.collectionExists) {
      return;
    }

    try {
      // Milvus doesn't support direct payload updates
      // We need to query, delete, and re-insert with updated payload
      const expr = toMilvusFilter(filter);
      
      // First, query to get existing data
      const queryResult = await this.client.query({
        collection_name: this.collectionName,
        expr: expr || '',
        output_fields: ['id', 'vector', 'payload'],
      });

      if (!queryResult.data || queryResult.data.length === 0) {
        return;
      }

      // Update payload and re-insert
      const updatedPoints: VectorPoint[] = queryResult.data.map((item: any) => ({
        id: item.id,
        vector: item.vector,
        payload: { ...item.payload, ...payload },
      }));

      // Delete old data
      await this.batchDelete(filter);
      
      // Insert updated data
      await this.batchSaveData(updatedPoints);
      
      return { updated: updatedPoints.length };
    } catch (error) {
      this.logger.error('Error updating payload in Milvus:', error);
      throw error;
    }
  }

  async batchSaveData(points: VectorPoint[]): Promise<any> {
    if (!points.length) {
      return;
    }

    // Get vector dimension
    const vector = points[0].vector;
    if (!Array.isArray(vector)) {
      throw new Error(`Cannot determine vector dimension: ${JSON.stringify(vector)}`);
    }

    const vectorDim = vector.length;
    if (vectorDim <= 0) {
      throw new Error(`Vector dimension is not positive: ${vectorDim}`);
    }

    await this.ensureCollectionExists(vectorDim);

    try {
      // Prepare data for insertion
      const data = points.map(point => ({
        id: point.id,
        vector: point.vector,
        payload: point.payload,
      }));

      const result = await this.client.insert({
        collection_name: this.collectionName,
        data,
      });

      // Flush to ensure data is persisted
      await this.client.flush({
        collection_names: [this.collectionName],
      });

      return result;
    } catch (error) {
      this.logger.error('Error saving data to Milvus:', error);
      throw error;
    }
  }

  async batchDelete(filter: VectorFilter): Promise<any> {
    if (!this.collectionExists) {
      return;
    }

    try {
      const expr = toMilvusFilter(filter);
      if (!expr) {
        this.logger.warn('Empty filter expression, skipping delete operation');
        return;
      }

      const result = await this.client.delete({
        collection_name: this.collectionName,
        filter: expr,
      });

      // Flush to ensure deletion is persisted
      await this.client.flush({
        collection_names: [this.collectionName],
      });

      return result;
    } catch (error) {
      this.logger.error('Error deleting data from Milvus:', error);
      throw error;
    }
  }

  async search(request: VectorSearchRequest, filter: VectorFilter): Promise<VectorSearchResult[]> {
    if (!this.collectionExists) {
      return [];
    }

    try {
      if (!request.vector) {
        throw new Error('Vector is required for Milvus search');
      }

      const expr = toMilvusFilter(filter);
      
      const searchParams = {
        collection_name: this.collectionName,
        vectors: [request.vector],
        search_params: {
          anns_field: 'vector',
          topk: request.limit || 10,
          metric_type: MetricType.COSINE,
          params: { nprobe: 10 },
        },
        output_fields: ['id', 'payload'],
        expr: expr || undefined,
      };

      const results = await this.client.search(searchParams);

      if (!results.results || results.results.length === 0) {
        return [];
      }

      return results.results[0].map((result: any) => ({
        id: String(result.id),
        score: result.score,
        payload: result.payload || {},
      }));
    } catch (error) {
      this.logger.error('Error searching in Milvus:', error);
      throw error;
    }
  }

  async scroll(request: VectorScrollRequest): Promise<VectorPoint[]> {
    if (!this.collectionExists) {
      return [];
    }

    try {
      const expr = toMilvusFilter(request.filter);
      
      // Milvus uses query for scrolling through data
      const queryParams: any = {
        collection_name: this.collectionName,
        expr: expr || '',
        output_fields: ['id', 'vector', 'payload'],
        limit: request.limit || 100,
      };

      // Handle offset (Milvus doesn't have direct offset support)
      if (request.offset) {
        // For pagination, we can use id-based filtering
        const offsetExpr = `id > "${request.offset}"`;
        queryParams.expr = expr ? `(${expr}) and ${offsetExpr}` : offsetExpr;
      }

      const result = await this.client.query(queryParams);

      if (!result.data) {
        return [];
      }

      return result.data.map((item: any) => ({
        id: String(item.id),
        vector: item.vector || [],
        payload: item.payload || {},
      }));
    } catch (error) {
      this.logger.error('Error scrolling in Milvus:', error);
      throw error;
    }
  }
}