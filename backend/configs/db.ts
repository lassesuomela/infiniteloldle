import "dotenv/config";
import mysql2 from "mysql2";
import type {
  FieldPacket,
  QueryError,
  RowDataPacket,
  ResultSetHeader,
} from "mysql2";

export type QueryCallback<
  T extends RowDataPacket[] | RowDataPacket[][] | ResultSetHeader =
    RowDataPacket[],
> = (err: QueryError | null, results: T, fields: FieldPacket[]) => void;

const pool = mysql2.createPool({
  host: process.env["DB_HOST"],
  user: process.env["DB_USERNAME"],
  password: process.env["DB_PASSWORD"],
  database: process.env["DB_DATABASE"],
  multipleStatements: true,
  connectionLimit: 100,
});

export default pool;
