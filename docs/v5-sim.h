#pragma once
#include <cstdio>
#include <cstdlib>
#include <cmath>
extern "C" __attribute__((import_module("robot"), import_name("call")))
double sim(int id, double a=0, double b=0, double c=0, double d=0, double e=0);

namespace vex {
enum unit {msec,sec,seconds=sec,deg,turns,rev=turns,pct,rpm,volt,cm,mm,inches,degrees=deg};
enum brakeType {coast,brake,hold};
enum directionType {forward=1,fwd=1,reverse=-1,revDir=-1};
enum gearSetting {ratio6_1,ratio18_1,ratio36_1};
enum device {primary,red,blue,green,purple,white,black,yellow,orange,mono60,monoM,monoL,monoS,monoXS};
enum port {PORT1=1,PORT2,PORT3,PORT4,PORT5,PORT6,PORT7,PORT8,PORT9,PORT10,PORT11,PORT12,PORT13,PORT14,PORT15,PORT16,PORT17,PORT18,PORT19,PORT20,PORT21};
struct timer {
  double start=0;
  void reset(){ start=sim(0); }
  void clear(){reset();}
  double time(unit u=msec){return (sim(0)-start)*(u==msec?1000:1);}
};
struct competition {
  inline static void (*routine)()=nullptr;
  void autonomous(void (*fn)()){routine=fn;}
  void drivercontrol(void (*)()){}
};
inline void wait(double t,unit u) {
  sim(1,t*(u==msec?1:1000));
  if(competition::routine && sim(30)) {
    auto fn=competition::routine;
    competition::routine=nullptr;
    fn();
    std::exit(0);
  }
}
struct inertial {
  inertial(int){}
  void calibrate(){}
  bool isCalibrating(){return false;}
  double heading(unit=deg){return sim(2);}
  void setHeading(double h,unit=deg){sim(3,h);}
};
struct distance {
  distance(int){}
  bool isObjectDetected(){return sim(4)>=0;}
  double objectDistance(unit u){return sim(4)*(u==mm?10:u==inches?1/2.54:1);}
};
struct motor {
  int port,side=0;
  motor(int p,bool=false):port(p){}
  motor(int p,gearSetting,bool=false):port(p){}
  void spin(directionType dir,double v,unit u){sim(5,side,int(dir)*v*(u==pct?.12:u==rpm?12/sim(15):1));}
  void stop(brakeType mode=coast){sim(6,side,mode);}
  void resetPosition(){sim(7,side);}
  double position(unit u=deg){return sim(8,side)/(u==turns?360:1);}
  double velocity(unit u=pct){return sim(9,side)*(u==rpm?sim(15)/100:1);}
  double voltage(unit=volt){return sim(10,side);}
  double temperature(){return 25;}
};
struct motor_group: motor {
  template<typename... Rest> motor_group(motor& first,Rest&... others):motor(first) {
    static_cast<void>(first);
    side=sim(11);
    first.side=side;
    ((others.side=side),...);
  }
};
struct digital_out { int pin; digital_out(int p):pin(p){} void set(bool v){sim(12,pin,v);} };
struct screen {
  template<typename... T> void print(const char *s,T... args){if constexpr(sizeof...(args)) std::printf(s,args...); else std::printf("%s",s);}
  void print(double v){std::printf("%g",v);}
  template<typename... T> void printAt(int,int,const char *s,T... args){print(s,args...);}
  void newLine(){std::puts("");}
  void drawRectangle(int,int,int,int,int){}
  void clearScreen(){} void setCursor(int,int){} void setPenColor(int){} void setFont(int){} void setOrigin(int,int){}
  bool pressing(){return false;} int xPosition(){return 0;} int yPosition(){return 0;}
};
struct brain {
  screen Screen;
  struct { int A=1,B=2,C=3,D=4,E=5,F=6,G=7,H=8; } ThreeWirePort;
  struct { double capacity(){return 100;} double current(){return 0;} double voltage(){return 12;} double temperature(){return 25;} } Battery;
  struct { bool isInserted(){return false;} } SDcard;
};
struct controller {
  controller(int=primary){}
  struct { int position(){return 0;} } Axis1,Axis2,Axis3,Axis4;
  struct { bool pressing(){return false;} } ButtonX,ButtonA,ButtonR1,ButtonR2;
  screen Screen;
};
struct thread { template<typename T> thread(T){} };
}
