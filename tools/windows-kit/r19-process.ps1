# SOURCE ONLY. Windows job owns each suspended child and all descendants.
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections;
using System.Runtime.InteropServices;
public static class R19Process {
 [StructLayout(LayoutKind.Sequential)] struct SI { public int cb; public string reserved,desktop,title; public int x,y,xs,ys,xc,yc,fill,flags; public short show,reserved2; public IntPtr reservedPtr,input,output,error; }
 [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr process,thread; public int pid,tid; }
 [StructLayout(LayoutKind.Sequential)] struct SA { public int length; public IntPtr descriptor; public bool inherit; }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string app,StringBuilder cmd,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string cwd,ref SI si,out PI pi);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateFile(string name,uint access,uint share,ref SA sa,uint creation,uint flags,IntPtr template);
 [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
 [StructLayout(LayoutKind.Sequential)] struct BasicLimit { public long processTime,jobTime; public uint flags; public UIntPtr min,max; public uint active; public UIntPtr affinity; public uint priority,scheduling; }
 [StructLayout(LayoutKind.Sequential)] struct IOCounters { public ulong readOps,writeOps,otherOps,readBytes,writeBytes,otherBytes; }
 [StructLayout(LayoutKind.Sequential)] struct ExtendedLimit { public BasicLimit basic; public IOCounters io; public UIntPtr processMemory,jobMemory,peakProcess,peakJob; }
 [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int kind,ref ExtendedLimit limits,int size);
 [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
 [StructLayout(LayoutKind.Sequential)] struct Accounting { public long user,kernel,periodUser,periodKernel; public uint faults,total,active,terminated; }
 [DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(IntPtr job,int kind,out Accounting data,int length,IntPtr returned);
 [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job,uint code);
 [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process,uint code);
 [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr thread);
 [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);
 [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process,out uint code);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 static string Quote(string s){var b=new StringBuilder("\"");int n=0;foreach(char c in s){if(c=='\\'){n++;continue;}if(c=='\"'){b.Append('\\',n*2+1);b.Append(c);}else{b.Append('\\',n);b.Append(c);}n=0;}b.Append('\\',n*2);b.Append('"');return b.ToString();}
 public static int Run(string exe,string[] args,string cwd,string log,int seconds,IDictionary values){
  IntPtr job=IntPtr.Zero,env=IntPtr.Zero,file=IntPtr.Zero,input=IntPtr.Zero;PI pi=new PI();bool started=false,assigned=false;
  try {
   job=CreateJobObject(IntPtr.Zero,null);if(job==IntPtr.Zero)return 201;
   var limits=new ExtendedLimit();limits.basic.flags=0x2000;if(!SetInformationJobObject(job,9,ref limits,Marshal.SizeOf(typeof(ExtendedLimit))))return 210;
   var sa=new SA{length=Marshal.SizeOf(typeof(SA)),inherit=true};file=CreateFile(log,0x40000000,1,ref sa,1,0,IntPtr.Zero);if(file==new IntPtr(-1))return 202;
   input=CreateFile("NUL",0x80000000,3,ref sa,3,0,IntPtr.Zero);if(input==new IntPtr(-1))return 202;
   var block=new StringBuilder();var keys=new System.Collections.Generic.List<string>();foreach(object key in values.Keys)keys.Add((string)key);keys.Sort(StringComparer.OrdinalIgnoreCase);foreach(string key in keys)block.Append(key+"="+values[key]+"\0");block.Append('\0');env=Marshal.StringToHGlobalUni(block.ToString());
   var cmd=new StringBuilder(Quote(exe));foreach(string arg in args)cmd.Append(" "+Quote(arg));
   var si=new SI{cb=Marshal.SizeOf(typeof(SI)),flags=0x100,output=file,error=file,input=input};
   if(!CreateProcess(exe,cmd,IntPtr.Zero,IntPtr.Zero,true,0x08000404,env,cwd,ref si,out pi))return 203;started=true;
   if(!AssignProcessToJobObject(job,pi.process))return 204;assigned=true;
   if(ResumeThread(pi.thread)==0xffffffff)return 205;
   uint wait=WaitForSingleObject(pi.process,(uint)(seconds*1000));if(wait!=0)return 206;
   uint code;if(!GetExitCodeProcess(pi.process,out code))return 207;return code==0?0:208;
  } finally {
   bool clean=true;
   if(assigned){clean=TerminateJobObject(job,209);Accounting a;int n=0;do{if(!QueryInformationJobObject(job,1,out a,Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero)){clean=false;break;}if(a.active==0)break;System.Threading.Thread.Sleep(50);}while(++n<100);if(a.active!=0)clean=false;}
   else if(started)clean=TerminateProcess(pi.process,209);
   if(started){WaitForSingleObject(pi.process,5000);CloseHandle(pi.thread);CloseHandle(pi.process);}
   if(file!=IntPtr.Zero&&file!=new IntPtr(-1))CloseHandle(file);if(input!=IntPtr.Zero&&input!=new IntPtr(-1))CloseHandle(input);if(job!=IntPtr.Zero)CloseHandle(job);if(env!=IntPtr.Zero)Marshal.FreeHGlobal(env);if(!clean)throw new Exception("owned-process-cleanup-failed");
  }
 }
}
'@
