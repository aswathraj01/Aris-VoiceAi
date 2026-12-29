'use strict';

class Conversation {
  #enabled = false;
  #epoch = 0;
  #messages = [];

  get enabled() { return this.#enabled; }

  toggle() {
    this.clear();
    this.#enabled = !this.#enabled;
  }

  clear() {
    this.#epoch++;
    this.#messages = [];
  }

  begin(question) {
    const epoch = this.#epoch;
    const user = { role: 'user', content: question };
    return {
      messages: [...this.#messages, user],
      complete: reply => {
        if (!this.#enabled || epoch !== this.#epoch) return;
        this.#epoch++;
        this.#messages = [...this.#messages.slice(-4),
          { ...user, content: question.slice(0, 1000) },
          { role: 'assistant', content: reply.slice(0, 1000) }];
      }
    };
  }
}
module.exports = Conversation;
