import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExerciseListMiniComponent } from './exercise-list-mini.component';
import { ExerciseService } from '../_services/exercise.service';
import { TargetAreaService } from '../_services/target-area.service';
import { of } from 'rxjs';
import { provideZonelessChangeDetection } from '@angular/core';
import { ExerciseDTO, PaginatedResultsOfExerciseDTO, TargetAreaDTO } from '../../api';
import { type Mocked } from 'vitest';

const TOTAL_EXERCISES = 25;

function buildExercises(count: number, firstId: number = 1): ExerciseDTO[] {
  return Array.from({ length: count }, (_, i) => (<ExerciseDTO>{
    id: firstId + i,
    name: `Exercise ${firstId + i}`,
    targetAreas: 'Chest, Triceps'
  }));
}

describe('ExerciseListMiniComponent', () => {
  let component: ExerciseListMiniComponent;
  let fixture: ComponentFixture<ExerciseListMiniComponent>;

  const exerciseServiceMock: Mocked<Pick<ExerciseService, 'getAll'>> = {
    getAll: vi.fn<ExerciseService['getAll']>().mockName('getAll')
  };

  const targetAreaServiceMock: Mocked<Pick<TargetAreaService, 'getAll'>> = {
    getAll: vi.fn<TargetAreaService['getAll']>().mockName('getAll')
  };

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const rows = (): HTMLButtonElement[] => Array.from(page().querySelectorAll<HTMLButtonElement>('.row'));
  const chip = (label: string): HTMLButtonElement =>
    Array.from(page().querySelectorAll<HTMLButtonElement>('.chip')).find(c => c.textContent?.trim() === label)!;
  const pagerButton = (label: string): HTMLButtonElement =>
    Array.from(page().querySelectorAll<HTMLButtonElement>('.pager button')).find(b => b.textContent?.includes(label))!;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    exerciseServiceMock.getAll.mockImplementation((first, pageSize) => of(<PaginatedResultsOfExerciseDTO>{
      results: buildExercises(Math.min(pageSize, TOTAL_EXERCISES - first), first + 1),
      totalCount: TOTAL_EXERCISES
    }));

    targetAreaServiceMock.getAll.mockImplementation(() => of(<TargetAreaDTO[]>[
      { id: 1, name: 'Chest' },
      { id: 2, name: 'Biceps' },
      { id: 3, name: 'Triceps' }
    ]));

    await TestBed.configureTestingModule({
      providers: [
        { provide: ExerciseService, useValue: exerciseServiceMock },
        { provide: TargetAreaService, useValue: targetAreaServiceMock },
        provideZonelessChangeDetection()
      ],
      imports: [ExerciseListMiniComponent]
    })
      .compileComponents();

    fixture = TestBed.createComponent(ExerciseListMiniComponent);
    component = fixture.componentInstance;
    await settle();
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks(); //Undoes the exerciseSelected.emit spy
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should get target areas', () => {
    expect(targetAreaServiceMock.getAll).toHaveBeenCalled();
    expect(component.targetAreas().length).toBe(3);
  });

  it('should load the first page of exercises unfiltered', () => {
    expect(exerciseServiceMock.getAll).toHaveBeenCalledWith(0, 10, null, null);
    expect(rows().length).toBe(10);
    expect(page().querySelector('.pager span')?.textContent).toContain('1–10 of 25');
  });

  it('should render a row with target area tags for each exercise', () => {
    expect(rows()[0].textContent).toContain('Exercise 1');
    expect(rows()[0].querySelectorAll('.area-tag').length).toBe(2);
  });

  it('should emit event when exercise is selected', () => {
    //ARRANGE
    const exerciseDTO = <ExerciseDTO>{};
    vi.spyOn(component.exerciseSelected, 'emit');

    //ACT
    component.selectExercise(exerciseDTO);

    //ASSERT
    expect(component.exerciseSelected.emit).toHaveBeenCalledWith(exerciseDTO);
  });

  it('should emit the exercise whose row is clicked', () => {
    vi.spyOn(component.exerciseSelected, 'emit');

    rows()[2].click();

    expect(component.exerciseSelected.emit).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
  });

  it('should filter by target area and keep the name filter when both are set', async () => {
    const search = page().querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'press';
    search.dispatchEvent(new Event('input'));
    await settle();
    await new Promise(resolve => setTimeout(resolve, 400)); //Real time: waits out the 300ms name debounce
    await settle();
    expect(exerciseServiceMock.getAll).toHaveBeenLastCalledWith(0, 10, 'press', null);

    chip('Chest').click();
    await settle();

    expect(exerciseServiceMock.getAll).toHaveBeenLastCalledWith(0, 10, 'press', ['Chest']);
  });

  it('should clear the target area filter with the All chip', async () => {
    chip('Chest').click();
    await settle();
    chip('All').click();
    await settle();

    expect(exerciseServiceMock.getAll).toHaveBeenLastCalledWith(0, 10, null, null);
  });

  it('should page forward and back', async () => {
    pagerButton('Next').click();
    await settle();
    expect(exerciseServiceMock.getAll).toHaveBeenLastCalledWith(10, 10, null, null);
    expect(page().querySelector('.pager span')?.textContent).toContain('11–20 of 25');

    pagerButton('Prev').click();
    await settle();
    expect(exerciseServiceMock.getAll).toHaveBeenLastCalledWith(0, 10, null, null);
  });

  it('should disable Prev on the first page and Next on the last', async () => {
    expect(pagerButton('Prev').disabled).toBe(true);

    pagerButton('Next').click();
    await settle();
    pagerButton('Next').click();
    await settle();

    expect(page().querySelector('.pager span')?.textContent).toContain('21–25 of 25');
    expect(pagerButton('Next').disabled).toBe(true);
  });

  it('should return to the first page when a filter changes', async () => {
    pagerButton('Next').click();
    await settle();

    chip('Biceps').click();
    await settle();

    expect(exerciseServiceMock.getAll).toHaveBeenLastCalledWith(0, 10, null, ['Biceps']);
  });
});
