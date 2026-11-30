import { WorkerEntrypoint } from 'cloudflare:workers';
import { EmailMessage } from 'cloudflare:email';
import { loginPayload } from './send.js';

export class Sender extends WorkerEntrypoint {
  async send(input){
    const p = await loginPayload(this.env.ACCT, input);
    await this.env.MAIL.send(new EmailMessage(p.from, p.to, p.raw));
    return 'ok';
  }
}

export default {
  async fetch(){
    return new Response(null, {status:404});
  }
};
