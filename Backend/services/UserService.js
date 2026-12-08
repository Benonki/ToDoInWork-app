const ProfileInfo = require("./ProfileInfo");

class UserService {
  constructor(userRepository) {
    this.userRepository = userRepository;
  }

  async getProfile(uid) {
    const user = await this.userRepository.findByFirebaseUid(uid);

    if (!user) {
      return null;
    }

    return ProfileInfo.toResponse(user);
  }

  async updateProfile(uid, infoData) {
    const user = await this.userRepository.findByFirebaseUid(uid);

    if (!user) {
      return null;
    }

    const info = ProfileInfo.validateRequired(infoData);
    const updatedUser = await this.userRepository.updateInfoByFirebaseUid(
      uid,
      info,
    );

    return ProfileInfo.toResponse(updatedUser);
  }
}

module.exports = UserService;
