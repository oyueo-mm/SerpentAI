import sys,time,json,os
sys.path.insert(0,os.getcwd())
import numpy as np, torch
from rl.envs import SerpentVecEnv
from rl.common import new_model
from stable_baselines3.common.vec_env import VecNormalize
from stable_baselines3.common.callbacks import BaseCallback
B=int(sys.argv[1]); T=int(sys.argv[2]); steps=int(sys.argv[3])
torch.set_num_threads(T)
v=SerpentVecEnv({"scenario":"D-mixed","maxSteps":1200},num_bridges=B,envs_per_bridge=56//B,seed=1)
m=new_model(v,3)
t={'env':0.,'train':0.}
o=v.step_wait
os_=v.step
def st(a):
    s=time.perf_counter(); r=os_(a); t['env']+=time.perf_counter()-s; return r
v.step=st
tr=m.train
def tt():
    s=time.perf_counter(); tr(); t['train']+=time.perf_counter()-s
m.train=tt
s=time.perf_counter(); m.learn(steps); e=time.perf_counter()-s
print(json.dumps(dict(bridges=B,envs=v.num_envs,torch_threads=T,steps=m.num_timesteps,sec=round(e,1),sps=round(m.num_timesteps/e),env_frac=round(t['env']/e,3),train_frac=round(t['train']/e,3),infer_other=round(1-(t['env']+t['train'])/e,3))))
v.close()
