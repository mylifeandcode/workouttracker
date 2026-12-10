import { Service } from '@angular/core';

@Service()
export class SoundService {

  public playSound(soundFile: string): void {
    const audio = new Audio(soundFile);
    audio.play();   
  }
  
}
