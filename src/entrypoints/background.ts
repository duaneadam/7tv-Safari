import { registerRpcServer } from '../background/rpc-server';

export default defineBackground(() => {
  registerRpcServer();
});
