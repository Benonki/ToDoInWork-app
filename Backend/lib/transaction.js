const AppError = require("./AppError");

async function withTransaction(prisma, operation) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
        maxWait: 5000,
        timeout: 10000,
      });
    } catch (error) {
      const cause = error.cause || error.meta?.driverAdapterError?.cause;
      const conflict = error.code === "P2034" || cause?.kind === "TransactionWriteConflict"
        || ["40001", "40P01"].includes(cause?.originalCode || error.code);
      if (!conflict) throw error;
      if (attempt === 2) {
        throw new AppError(409, "Dane zostały zmienione w tym samym czasie. Spróbuj ponownie.");
      }
    }
  }
}

module.exports = withTransaction;
