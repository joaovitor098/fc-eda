export function createUnitOfWork(pool) {
  return {
    async run(callback) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const result = await callback({
          execute: connection.execute.bind(connection),
        });
        await connection.commit();
        return result;
      } catch (error) {
        try {
          await connection.rollback();
        } catch {
          connection.destroy();
        }
        throw error;
      } finally {
        connection.release();
      }
    },
  };
}
