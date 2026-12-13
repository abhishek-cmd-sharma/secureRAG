# MongoDB Atlas Vector Search Setup Guide (No Credit Card Required)

## 1. Automatic Index Creation (Already Verified on Your Cluster)

Your MongoDB Atlas cluster (`MongoDB 8.0.40`) supports **Atlas Vector Search** on your existing tier **without requiring a payment card**.

During verification, `initializeVectorStore()` automatically created and verified `vector_index` on collection `securerag_chunks` (`status: READY`, `queryable: true`).

---

## 2. Manual Verification / Creation in MongoDB Atlas UI

If you ever recreate the database or deploy to a new Atlas cluster:

1. Log in to **MongoDB Atlas** (`cloud.mongodb.com`).
2. Open your cluster and go to **Atlas Search** (or **Browse Collections → Search Indexes**).
3. Click **Create Search Index** → choose **JSON Editor** → **Next**.
4. Select database (`test` or `securerag`) and collection **`securerag_chunks`**.
5. Set **Index Name** to:
   ```text
   vector_index
   ```
6. Paste the exact JSON definition:
   ```json
   {
     "fields": [
       {
         "type": "vector",
         "path": "embedding",
         "numDimensions": 768,
         "similarity": "cosine"
       },
       {
         "type": "filter",
         "path": "organizationId"
       },
       {
         "type": "filter",
         "path": "documentId"
       },
       {
         "type": "filter",
         "path": "userId"
       }
     ]
   }
   ```
7. Click **Next** → **Create Search Index**. Wait ~30 seconds until status shows **Active / READY**.

---

## 3. Atlas Network Access for Render

In MongoDB Atlas → **Network Access** → **Add IP Address**:
- Add Render's outbound IPs (or `0.0.0.0/0` with strong database user credentials).
