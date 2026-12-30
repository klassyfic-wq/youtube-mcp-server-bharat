import { spawn } from "node:child_process";

function execute(command,args,timeoutMs=120000){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,args,{stdio:["ignore","pipe","pipe"]});let stdout="",stderr="",settled=false;
  const timer=setTimeout(()=>{child.kill("SIGKILL");if(!settled){settled=true;reject(new Error("Media QA command timed out."));}},timeoutMs);
  child.stdout.on("data",chunk=>stdout=(stdout+chunk.toString()).slice(-200000));
  child.stderr.on("data",chunk=>stderr=(stderr+chunk.toString()).slice(-200000));
  child.on("error",error=>{clearTimeout(timer);if(!settled){settled=true;reject(new Error(command+" unavailable: "+error.message));}});
  child.on("close",code=>{clearTimeout(timer);if(settled)return;settled=true;code===0?resolve({stdout,stderr}):reject(new Error(command+" exited "+code+": "+stderr.slice(-3000)));});
 });
}
const numericFps=value=>{if(typeof value!=="string")return 0;const [a,b]=value.split("/").map(Number);return b? a/b:Number(a)||0;};
export async function inspectMediaFile({file,expected={},ffprobeBin=process.env.FFPROBE_BIN||"ffprobe",ffmpegBin=process.env.FFMPEG_BIN||"ffmpeg"}={}){
 if(typeof file!=="string"||!file)throw new Error("Media QA requires a file path.");
 const probeResult=await execute(ffprobeBin,["-v","error","-show_format","-show_streams","-of","json",file]);
 let probe;try{probe=JSON.parse(probeResult.stdout);}catch{throw new Error("ffprobe returned invalid JSON.");}
 const streams=Array.isArray(probe.streams)?probe.streams:[];
 const video=streams.find(item=>item.codec_type==="video"),audio=streams.find(item=>item.codec_type==="audio");
 const duration=Number(probe.format?.duration||video?.duration||0);
 const checks=[];
 const check=(name,pass,details)=>checks.push({name,status:pass?"pass":"fail",details});
 check("video_stream",Boolean(video),"A video stream must be present.");
 check("audio_stream",Boolean(audio),"An audio stream must be present.");
 check("duration",Number.isFinite(duration)&&duration>0&&duration<=3600,"Duration must be between 0 and 3600 seconds.");
 if(Number.isFinite(expected.durationSeconds)){
  const tolerance=Number.isFinite(expected.durationToleranceSeconds)?Math.max(0,Math.min(5,expected.durationToleranceSeconds)):0.25;
  check("expected_duration",Math.abs(duration-expected.durationSeconds)<=tolerance,`Expected duration ${expected.durationSeconds}s ± ${tolerance}s; got ${duration.toFixed(3)}s.`);
 }
 if(video){
  check("resolution",(!expected.width||video.width===expected.width)&&(!expected.height||video.height===expected.height),`Expected ${expected.width||"any"}x${expected.height||"any"}; got ${video.width}x${video.height}.`);
  const fps=numericFps(video.avg_frame_rate||video.r_frame_rate);
  check("frame_rate",!expected.fps||Math.abs(fps-expected.fps)<0.02,`Expected ${expected.fps||"any"} fps; got ${fps.toFixed(3)}.`);
 }
 const videoStart=Number(video?.start_time),audioStart=Number(audio?.start_time);
 if(Number.isFinite(videoStart)&&Number.isFinite(audioStart)){
  const startTolerance=Number.isFinite(expected.streamStartToleranceSeconds)?Math.max(0,Math.min(2,expected.streamStartToleranceSeconds)):0.15;
  check("stream_start_alignment",Math.abs(videoStart-audioStart)<=startTolerance,"Video/audio stream start offset is "+Math.abs(videoStart-audioStart).toFixed(3)+"s; maximum is "+startTolerance+"s.");
 }
 const videoDuration=Number(video?.duration), audioDuration=Number(audio?.duration);
 if(Number.isFinite(videoDuration)&&videoDuration>0&&Number.isFinite(audioDuration)&&audioDuration>0){
  const tolerance=Number.isFinite(expected.streamDurationToleranceSeconds)?Math.max(0,Math.min(5,expected.streamDurationToleranceSeconds)):0.5;
  check("stream_duration_alignment",Math.abs(videoDuration-audioDuration)<=tolerance,`Video/audio stream duration difference is ${Math.abs(videoDuration-audioDuration).toFixed(3)}s; maximum is ${tolerance}s.`);
 }
 const blackMinSeconds=Number.isFinite(expected.blackMinSeconds)?Math.max(0.25,Math.min(10,expected.blackMinSeconds)):1;
 const frozenMinSeconds=Number.isFinite(expected.frozenMinSeconds)?Math.max(0.5,Math.min(30,expected.frozenMinSeconds)):3;
 const silenceMinSeconds=Number.isFinite(expected.silenceMinSeconds)?Math.max(0.1,Math.min(10,expected.silenceMinSeconds)):0.5;
 const silenceNoiseDb=Number.isFinite(expected.silenceNoiseDb)?Math.max(-90,Math.min(-10,expected.silenceNoiseDb)):-55;
 const blackThreshold=Number.isFinite(expected.blackPixelThreshold)?Math.max(0.01,Math.min(0.5,expected.blackPixelThreshold)):0.10;
 const freezeNoiseDb=Number.isFinite(expected.freezeNoiseDb)?Math.max(-80,Math.min(-10,expected.freezeNoiseDb)):-50;
 const diagnostics=await execute(ffmpegBin,["-hide_banner","-i",file,"-vf",`blackdetect=d=${blackMinSeconds}:pix_th=${blackThreshold},freezedetect=n=${freezeNoiseDb}dB:d=${frozenMinSeconds},fps=1,signalstats,metadata=print:key=lavfi.signalstats.YLOW,metadata=print:key=lavfi.signalstats.YHIGH,metadata=print:key=lavfi.signalstats.YAVG`,"-af",`volumedetect,silencedetect=noise=${silenceNoiseDb}dB:d=${silenceMinSeconds}`,"-f","null","-"],180000);
 const parseSegments=(startPattern,endPattern)=>{
  const starts=[...diagnostics.stderr.matchAll(startPattern)].map(match=>Number(match[1])).filter(Number.isFinite);
  const ends=[...diagnostics.stderr.matchAll(endPattern)].map(match=>({time:Number(match[1]),duration:Number(match[2])})).filter(item=>Number.isFinite(item.time)&&Number.isFinite(item.duration));
  return starts.map((start,index)=>({startSeconds:start,endSeconds:ends[index]?.time??null,durationSeconds:ends[index]?.duration??null}));
 };
 const blackSegments=parseSegments(/black_start:\s*([0-9.]+)/g,/black_end:\s*([0-9.]+)\s+black_duration:\s*([0-9.]+)/g);
 const frozenSegmentsDetail=parseSegments(/freeze_start:\s*([0-9.]+)/g,/freeze_end:\s*([0-9.]+)\s*\|?\s*freeze_duration:\s*([0-9.]+)/g);
 const silenceSegments=parseSegments(/silence_start:\s*([0-9.]+)/g,/silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/g);
 const blackFrames=blackSegments.length;
 const frozenSegments=frozenSegmentsDetail.length;
 const peakMatch=diagnostics.stderr.match(/max_volume:\s*(-?Infinity|-?[0-9.]+) dB/);
 const meanMatch=diagnostics.stderr.match(/mean_volume:\s*(-?Infinity|-?[0-9.]+) dB/);
 const silenceDurations=silenceSegments.map(item=>item.durationSeconds).filter(Number.isFinite);
 const maxSilenceSeconds=silenceDurations.length?Math.max(...silenceDurations):0;
 const readMetric=key=>[...diagnostics.stderr.matchAll(new RegExp("lavfi\\.signalstats\\."+key+"=([0-9.]+)","g"))].map(match=>Number(match[1])).filter(Number.isFinite);
 const luminanceSamples=readMetric("YAVG"),lowSamples=readMetric("YLOW"),highSamples=readMetric("YHIGH");
 const visualLuminance=luminanceSamples.length?{sampleCount:luminanceSamples.length,min:Number(Math.min(...luminanceSamples).toFixed(2)),mean:Number((luminanceSamples.reduce((sum,value)=>sum+value,0)/luminanceSamples.length).toFixed(2)),max:Number(Math.max(...luminanceSamples).toFixed(2))}:null;
 const contrastSamples=lowSamples.length===highSamples.length?highSamples.map((value,index)=>Math.max(0,value-lowSamples[index])):[];
 const visualContrast=contrastSamples.length?{sampleCount:contrastSamples.length,min:Number(Math.min(...contrastSamples).toFixed(2)),mean:Number((contrastSamples.reduce((sum,value)=>sum+value,0)/contrastSamples.length).toFixed(2)),max:Number(Math.max(...contrastSamples).toFixed(2))}:null;
 if(visualLuminance){
  const minLuma=Number.isFinite(expected.minAverageLuma)?Math.max(0,Math.min(255,expected.minAverageLuma)):2;
  const maxLuma=Number.isFinite(expected.maxAverageLuma)?Math.max(0,Math.min(255,expected.maxAverageLuma)):250;
  check("visual_luminance",visualLuminance.min>=minLuma&&visualLuminance.max<=maxLuma,"Sampled frame luma range "+visualLuminance.min.toFixed(1)+"–"+visualLuminance.max.toFixed(1)+"; expected "+minLuma+"–"+maxLuma+".");
 }
 if(visualContrast){
  const minContrast=Number.isFinite(expected.minFrameContrast)?Math.max(0,Math.min(255,expected.minFrameContrast)):8;
  check("visual_contrast",visualContrast.min>=minContrast,"Sampled frame contrast minimum "+visualContrast.min.toFixed(1)+"; expected at least "+minContrast+".");
 }
 const peakDb=peakMatch?Number(peakMatch[1]):-Infinity;
 const meanDb=meanMatch?Number(meanMatch[1]):-Infinity;
 // Global loudness can hide dialogue dropouts beneath a continuous music bed.
 // Re-measure one-second audio windows independently to expose local quiet gaps.
 let audioWindowRmsDb=[];
 if(audio){
  const windowResult=await execute(ffmpegBin,["-hide_banner","-i",file,"-map","0:a:0","-vn","-af","aresample=44100,asetnsamples=n=44100:p=1,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level","-f","null","-"],180000);
   let currentWindowTime=null;
   for(const line of windowResult.stderr.split(/\r?\n/)){
    const timeMatch=line.match(/pts_time:([0-9.]+)/);
    if(timeMatch)currentWindowTime=Number(timeMatch[1]);
    const rmsMatch=line.match(/lavfi\.astats\.Overall\.RMS_level=(-?Infinity|-?[0-9.]+)/);
    if(rmsMatch){const rms=Number(rmsMatch[1]);if(Number.isFinite(rms))audioWindowRmsDb.push({timeSeconds:Number.isFinite(currentWindowTime)?currentWindowTime:audioWindowRmsDb.length,rmsDb:rms});}
   }
 }
 const loudnessResult=audio?await execute(ffmpegBin,["-hide_banner","-i",file,"-map","0:a:0","-vn","-af","ebur128=peak=true","-f","null","-"],180000):{stderr:""};
 const integratedMatch=loudnessResult.stderr.match(/\bI:\s*(-?[0-9.]+)\s*LUFS/i);
 const rangeMatch=loudnessResult.stderr.match(/\bLRA:\s*([0-9.]+)\s*LU/i);
 const truePeakMatch=loudnessResult.stderr.match(/\bPeak:\s*(-?[0-9.]+)\s*dBFS/i);
 const loudnessStats=(integratedMatch||rangeMatch||truePeakMatch)?{
  integratedLufs:integratedMatch?Number(integratedMatch[1]):null,
  loudnessRangeLu:rangeMatch?Number(rangeMatch[1]):null,
  truePeakDbfs:truePeakMatch?Number(truePeakMatch[1]):null
 }:null;
 const minAudioWindowRmsDb=Number.isFinite(expected.minAudioWindowRmsDb)?Math.max(-90,Math.min(-10,expected.minAudioWindowRmsDb)):-55;
 const quietAudioWindows=audioWindowRmsDb.filter(window=>window.rmsDb<minAudioWindowRmsDb);
 let currentQuietRun=0,longestQuietRun=0;
 for(const window of audioWindowRmsDb){if(window.rmsDb<minAudioWindowRmsDb){currentQuietRun++;longestQuietRun=Math.max(longestQuietRun,currentQuietRun);}else currentQuietRun=0;}
 const audioWindowStats=audioWindowRmsDb.length?{
  sampleCount:audioWindowRmsDb.length,
  minRmsDb:Number(Math.min(...audioWindowRmsDb.map(window=>window.rmsDb)).toFixed(2)),
  meanRmsDb:Number((audioWindowRmsDb.reduce((sum,window)=>sum+window.rmsDb,0)/audioWindowRmsDb.length).toFixed(2)),
  quietWindowCount:quietAudioWindows.length,
  longestQuietRunWindows:longestQuietRun,
  quietWindows:quietAudioWindows.map(window=>({timeSeconds:Number(window.timeSeconds.toFixed(3)),rmsDb:Number(window.rmsDb.toFixed(2))})),
  quietThresholdDb:minAudioWindowRmsDb
 }:null;
 const maxBlackSegments=Number.isInteger(expected.maxBlackSegments)?Math.max(0,Math.min(100,expected.maxBlackSegments)):0;
 const maxFrozenSegments=Number.isInteger(expected.maxFrozenSegments)?Math.max(0,Math.min(100,expected.maxFrozenSegments)):0;
 check("black_frames",blackFrames<=maxBlackSegments,`Detected ${blackFrames} black segments lasting at least ${blackMinSeconds}s; maximum allowed is ${maxBlackSegments}.`);
 check("frozen_frames",frozenSegments<=maxFrozenSegments,`Detected ${frozenSegments} frozen segments lasting at least ${frozenMinSeconds}s; maximum allowed is ${maxFrozenSegments}.`);
 check("audio_level",Boolean(audio)&&Number.isFinite(meanDb)&&meanDb>-65,`Measured mean audio level ${Number.isFinite(meanDb)?meanDb.toFixed(2):"silent or unknown"} dBFS; expected above -65 dBFS.`);
 check("audio_clipping",Boolean(audio)&&Number.isFinite(peakDb)&&peakDb<=-0.1,`Measured audio peak ${Number.isFinite(peakDb)?peakDb.toFixed(2):"silent or unknown"} dBFS; expected at or below -0.1 dBFS.`);
 if(Number.isFinite(expected.maxSilenceSeconds)) check("long_audio_silence",Boolean(audio)&&maxSilenceSeconds<=Math.max(0,expected.maxSilenceSeconds),`Longest detected audio silence is ${maxSilenceSeconds.toFixed(2)}s; maximum is ${Math.max(0,expected.maxSilenceSeconds)}s.`);
 if(Number.isInteger(expected.maxQuietAudioWindows)) check("quiet_audio_windows",Boolean(audio)&&audioWindowStats!==null&&quietAudioWindows.length<=Math.max(0,expected.maxQuietAudioWindows),`Detected ${quietAudioWindows.length} one-second audio windows below ${minAudioWindowRmsDb} dBFS; maximum is ${Math.max(0,expected.maxQuietAudioWindows)}.`);
 if(Number.isInteger(expected.maxConsecutiveQuietAudioWindows)) check("consecutive_quiet_audio_windows",Boolean(audio)&&audioWindowStats!==null&&longestQuietRun<=Math.max(0,expected.maxConsecutiveQuietAudioWindows),`Longest consecutive quiet run is ${longestQuietRun} one-second windows below ${minAudioWindowRmsDb} dBFS; maximum is ${Math.max(0,expected.maxConsecutiveQuietAudioWindows)}.`);
 if(Number.isFinite(expected.maxTruePeakDbfs)) check("true_peak_ceiling",Boolean(audio)&&Number.isFinite(loudnessStats?.truePeakDbfs)&&loudnessStats.truePeakDbfs<=Math.max(-9,Math.min(0,expected.maxTruePeakDbfs)),`Measured EBU true peak ${Number.isFinite(loudnessStats?.truePeakDbfs)?loudnessStats.truePeakDbfs.toFixed(2):"unknown"} dBFS; ceiling is ${Math.max(-9,Math.min(0,expected.maxTruePeakDbfs))} dBFS.`);
 if(Number.isFinite(expected.minIntegratedLufs)) check("integrated_loudness_min",Boolean(audio)&&Number.isFinite(loudnessStats?.integratedLufs)&&loudnessStats.integratedLufs>=Math.max(-40,Math.min(-5,expected.minIntegratedLufs)),`Measured integrated loudness ${Number.isFinite(loudnessStats?.integratedLufs)?loudnessStats.integratedLufs.toFixed(2):"unknown"} LUFS; minimum is ${Math.max(-40,Math.min(-5,expected.minIntegratedLufs))} LUFS.`);
 if(Number.isFinite(expected.maxIntegratedLufs)) check("integrated_loudness_max",Boolean(audio)&&Number.isFinite(loudnessStats?.integratedLufs)&&loudnessStats.integratedLufs<=Math.max(-40,Math.min(-5,expected.maxIntegratedLufs)),`Measured integrated loudness ${Number.isFinite(loudnessStats?.integratedLufs)?loudnessStats.integratedLufs.toFixed(2):"unknown"} LUFS; maximum is ${Math.max(-40,Math.min(-5,expected.maxIntegratedLufs))} LUFS.`);
 return {status:checks.every(item=>item.status==="pass")?"pass":"fail",durationSeconds:duration,diagnostics:{blackSegments,frozenSegments:frozenSegmentsDetail,silenceSegments,visualLuminance,visualContrast,audioWindowStats,loudnessStats},video:video?{codec:video.codec_name,width:video.width,height:video.height,fps:numericFps(video.avg_frame_rate||video.r_frame_rate)}:null,audio:audio?{codec:audio.codec_name,sampleRate:audio.sample_rate,channels:audio.channels,meanVolumeDb:Number.isFinite(meanDb)?meanDb:null,peakDb:Number.isFinite(peakDb)?peakDb:null,maxSilenceSeconds}:null,checks};
}
