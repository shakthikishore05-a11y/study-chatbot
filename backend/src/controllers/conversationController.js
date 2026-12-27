export function createConversationController(conversationService) {
  return {
    async list(req, res) {
      const conversations = await conversationService.list(res.locals.ownerId, res.locals.searchQuery);
      res.json({ conversations });
    },

    async get(req, res) {
      const conversation = await conversationService.get(res.locals.ownerId, req.params.id);
      res.json({ conversation });
    },

    async update(req, res) {
      const conversation = await conversationService.update(
        res.locals.ownerId,
        req.params.id,
        res.locals.conversationChanges,
      );
      res.json({ conversation });
    },

    async delete(req, res) {
      await conversationService.delete(res.locals.ownerId, req.params.id);
      res.status(204).end();
    },
  };
}
