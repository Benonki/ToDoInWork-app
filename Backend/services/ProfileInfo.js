class ProfileInfo {
  static validateRequired(info) {
    const { firstName, lastName } = info || {};

    if (typeof firstName !== "string" || typeof lastName !== "string") {
      throw new Error("Imie i nazwisko sa wymagane");
    }

    const normalizedInfo = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
    };

    if (!normalizedInfo.firstName || !normalizedInfo.lastName) {
      throw new Error("Imie i nazwisko sa wymagane");
    }

    return normalizedInfo;
  }

  static toResponse(user) {
    if (!user) return null;

    const { firstName, lastName, ...data } = user;
    return { ...data, info: { firstName, lastName } };
  }
}

module.exports = ProfileInfo;